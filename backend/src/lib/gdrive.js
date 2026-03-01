/**
 * gdrive.js — Google Drive backup integration
 *
 * Uses Google's OAuth2 service-account authentication (recommended for
 * server-to-server use). Requires a service account JSON key file.
 *
 * Setup:
 *  1. Create a Google Cloud project
 *  2. Enable the Drive API
 *  3. Create a Service Account and download the JSON key
 *  4. Share your target Drive folder with the service account email
 *  5. Set env vars:
 *       GDRIVE_CREDENTIALS=/path/to/service-account.json  (or paste JSON directly)
 *       GDRIVE_FOLDER_ID=<Google Drive folder ID>
 *       GDRIVE_BACKUP_FREQUENCY=daily|weekly|manual
 *
 * The service account key can be provided in two ways:
 *   - As a file path in GDRIVE_CREDENTIALS
 *   - As raw JSON in GDRIVE_CREDENTIALS_JSON
 */
const fs   = require("fs");
const path = require("path");
const https = require("https");

/* ── Configuration read from environment variables ─────────────── */
const GDRIVE_FOLDER_ID  = process.env.GDRIVE_FOLDER_ID  || "";
const GDRIVE_FREQUENCY  = process.env.GDRIVE_BACKUP_FREQUENCY || "daily"; // daily|weekly|manual
const BACKUP_DIR        = process.env.BACKUP_DIR || "/app/backups";

/**
 * Load Google service-account credentials from either:
 *   - GDRIVE_CREDENTIALS_JSON (raw JSON string in env var), or
 *   - GDRIVE_CREDENTIALS (file path)
 * Returns null if neither is configured.
 */
function loadCredentials() {
  // Option 1: raw JSON pasted into env var
  if (process.env.GDRIVE_CREDENTIALS_JSON) {
    try {
      return JSON.parse(process.env.GDRIVE_CREDENTIALS_JSON);
    } catch {
      console.error("[GDrive] GDRIVE_CREDENTIALS_JSON is not valid JSON");
      return null;
    }
  }
  // Option 2: file path
  const credPath = process.env.GDRIVE_CREDENTIALS;
  if (credPath && fs.existsSync(credPath)) {
    try {
      return JSON.parse(fs.readFileSync(credPath, "utf8"));
    } catch {
      console.error("[GDrive] Failed to read credentials file:", credPath);
      return null;
    }
  }
  return null;
}

/** Returns true if Google Drive is fully configured */
function isConfigured() {
  const creds = loadCredentials();
  return !!(creds && GDRIVE_FOLDER_ID);
}

/* ── JWT / OAuth2 helpers (no googleapis dependency needed) ──────── */

/** Base64url encode a buffer */
function b64url(buf) {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=/g, "");
}

/**
 * Build and sign a JWT for Google OAuth2 using the service account's RSA key.
 * Returns an access token (string) valid for 1 hour.
 */
async function getAccessToken(creds) {
  const { createSign } = require("crypto");

  const now   = Math.floor(Date.now() / 1000);
  const claim = {
    iss:   creds.client_email,
    scope: "https://www.googleapis.com/auth/drive.file",
    aud:   "https://oauth2.googleapis.com/token",
    iat:   now,
    exp:   now + 3600,
  };

  const header  = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = b64url(JSON.stringify(claim));
  const sign    = createSign("RSA-SHA256");
  sign.update(`${header}.${payload}`);
  const sig     = b64url(sign.sign(creds.private_key));
  const jwt     = `${header}.${payload}.${sig}`;

  // Exchange JWT for access token
  const body = `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${jwt}`;
  const data = await httpPost("https://oauth2.googleapis.com/token", body, {
    "Content-Type": "application/x-www-form-urlencoded",
  });
  const json = JSON.parse(data);
  if (!json.access_token) throw new Error("Failed to get Drive access token: " + JSON.stringify(json));
  return json.access_token;
}

/** Minimal HTTPS helper — POST with body, returns response body string */
function httpPost(url, body, headers) {
  return new Promise((resolve, reject) => {
    const u   = new URL(url);
    const req = https.request({
      hostname: u.hostname, path: u.pathname + u.search,
      method: "POST", headers: { ...headers, "Content-Length": Buffer.byteLength(body) },
    }, (res) => {
      let d = "";
      res.on("data", c => { d += c; });
      res.on("end", () => resolve(d));
    });
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

/** Minimal multipart/form-data uploader for Drive Files API */
function httpMultipartPost(url, metadata, fileStream, fileSize, token, mimeType) {
  return new Promise((resolve, reject) => {
    const boundary = "CRMBackup" + Date.now();
    const metaPart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`;
    const filePart = `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`;
    const endPart  = `\r\n--${boundary}--`;

    const contentLength = Buffer.byteLength(metaPart) + Buffer.byteLength(filePart) + fileSize + Buffer.byteLength(endPart);

    const u   = new URL(url);
    const req = https.request({
      hostname: u.hostname, path: u.pathname + u.search, method: "POST",
      headers: {
        "Authorization":  `Bearer ${token}`,
        "Content-Type":   `multipart/related; boundary="${boundary}"`,
        "Content-Length": contentLength,
      },
    }, (res) => {
      let d = "";
      res.on("data", c => { d += c; });
      res.on("end", () => resolve(d));
    });
    req.on("error", reject);

    req.write(metaPart);
    req.write(filePart);
    fileStream.pipe(req, { end: false });
    fileStream.on("end", () => { req.write(endPart); req.end(); });
    fileStream.on("error", reject);
  });
}

/**
 * uploadBackup — uploads a local .sql.gz backup file to Google Drive.
 * @param {string} filename — just the file name (not full path)
 * @returns {Promise<{id, webViewLink}>} — Drive file metadata
 */
async function uploadBackup(filename) {
  if (!isConfigured()) {
    throw new Error("Google Drive is not configured. Set GDRIVE_CREDENTIALS and GDRIVE_FOLDER_ID.");
  }
  const creds    = loadCredentials();
  const token    = await getAccessToken(creds);
  const filePath = path.join(BACKUP_DIR, path.basename(filename));

  if (!fs.existsSync(filePath)) throw new Error("Backup file not found: " + filename);

  const stat     = fs.statSync(filePath);
  const stream   = fs.createReadStream(filePath);

  const metadata = {
    name:    filename,
    parents: [GDRIVE_FOLDER_ID],
    mimeType: "application/gzip",
    description: `Airfaiba CRM auto-backup — ${new Date().toISOString()}`,
  };

  const response = await httpMultipartPost(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink",
    metadata, stream, stat.size, token, "application/gzip"
  );

  const result = JSON.parse(response);
  if (!result.id) throw new Error("Drive upload failed: " + response);

  console.log(`[GDrive] Uploaded ${filename} → ${result.id}`);
  return result;
}

/**
 * getStatus — returns the current Drive configuration status.
 */
function getStatus() {
  const configured = isConfigured();
  const creds      = loadCredentials();
  return {
    configured,
    frequency:  GDRIVE_FREQUENCY,
    folder_id:  GDRIVE_FOLDER_ID || null,
    email:      creds?.client_email || null,
    has_credentials: !!creds,
    has_folder: !!GDRIVE_FOLDER_ID,
  };
}

module.exports = { uploadBackup, isConfigured, getStatus, GDRIVE_FREQUENCY };
