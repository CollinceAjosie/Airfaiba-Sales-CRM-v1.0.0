# Airfaiba Sales CRM

A full-featured, self-hosted sales CRM for managing leads, agents, commissions,
and pipeline tracking — built with React, Node.js, PostgreSQL, and Docker.

---

## Table of Contents

1. [Quick Start (Local Development)](#1-quick-start-local-development)
2. [Production Deployment](#2-production-deployment)
3. [HTTPS / SSL Setup (Let's Encrypt)](#3-https--ssl-setup-lets-encrypt)
4. [Google Drive Automatic Backups](#4-google-drive-automatic-backups)
5. [Android PWA Installation](#5-android-pwa-installation)
6. [iOS Installation (Add to Home Screen)](#6-ios-installation-add-to-home-screen)
7. [Environment Variables Reference](#7-environment-variables-reference)
8. [Feature Overview](#8-feature-overview)
9. [Upgrading](#9-upgrading)
10. [Troubleshooting](#10-troubleshooting)

---

## 1. Quick Start (Local Development)

### Prerequisites

- Docker Desktop (Mac / Windows) or Docker Engine + Docker Compose (Linux)
- Git

### Steps

```bash
# 1. Clone the repository
git clone <your-repo-url> airfaiba-crm
cd airfaiba-crm

# 2. Copy the example environment file and fill in your values
cp .env.example .env
nano .env        # or use any text editor

# 3. Build and start all services
docker compose up --build

# 4. Open in browser
# http://localhost
```

On first run the system creates:
- A **Superadmin** account using the credentials in `.env`
- All default lead stages (New Lead → Interested → Contacted → … → Lost → Converted)
- Default packages

---

## 2. Production Deployment

### Server Requirements

- Ubuntu 22.04 (or any Linux with Docker support)
- Minimum 1 GB RAM, 20 GB disk
- Port 80 open (and 443 if using HTTPS)

### Deploy Steps

```bash
# On your server:
sudo apt update && sudo apt install -y docker.io docker-compose-v2 git
sudo systemctl enable --now docker

# Clone / upload the project
git clone <your-repo-url> ~/airfaiba-crm
cd ~/airfaiba-crm

# Configure environment
cp .env.example .env
nano .env   # set strong passwords, your domain, JWT secret, etc.

# Build and start
docker compose up -d --build

# Verify all containers are healthy
docker compose ps
```

### Updating to a new version

```bash
cd ~/airfaiba-crm
git pull                                         # or upload new files manually
docker compose build --no-cache frontend backend
docker compose up -d
```

---

## 3. HTTPS / SSL Setup (Let's Encrypt)

HTTPS is **required** for:
- PWA install prompt on Android Chrome
- Push notifications
- Secure login over the public internet

### Option A — Certbot with Nginx (Recommended)

#### Step 1: Install Certbot

```bash
sudo apt update
sudo apt install -y certbot
```

#### Step 2: Point your domain to the server

In your DNS provider (Cloudflare, GoDaddy, etc.), add an A record:

```
Type:  A
Name:  crm          (or @ for root, or any subdomain)
Value: <your server IP address>
TTL:   300
```

Wait 5–15 minutes for DNS propagation.

#### Step 3: Obtain the certificate

```bash
# Stop nginx first so Certbot can use port 80
cd ~/airfaiba-crm
docker compose stop nginx

# Obtain the certificate (replace with your actual domain)
sudo certbot certonly --standalone -d crm.yourdomain.com
```

Certificates are saved to:
- `/etc/letsencrypt/live/crm.yourdomain.com/fullchain.pem`
- `/etc/letsencrypt/live/crm.yourdomain.com/privkey.pem`

#### Step 4: Update nginx/nginx.conf for HTTPS

Replace the contents of `nginx/nginx.conf` with:

```nginx
worker_processes auto;
events { worker_connections 1024; }

http {
    include       /etc/nginx/mime.types;
    default_type  application/octet-stream;
    sendfile on;
    keepalive_timeout 65;
    gzip on;
    gzip_types text/plain text/css application/json application/javascript image/svg+xml;

    upstream backend  { server backend:4000; }
    upstream frontend { server frontend:3000; }

    # Redirect all HTTP traffic to HTTPS
    server {
        listen 80;
        server_name crm.yourdomain.com;
        return 301 https://$host$request_uri;
    }

    server {
        listen 443 ssl;
        server_name crm.yourdomain.com;
        client_max_body_size 210M;

        ssl_certificate     /etc/letsencrypt/live/crm.yourdomain.com/fullchain.pem;
        ssl_certificate_key /etc/letsencrypt/live/crm.yourdomain.com/privkey.pem;
        ssl_protocols       TLSv1.2 TLSv1.3;
        ssl_ciphers         HIGH:!aNULL:!MD5;

        # Service worker must never be cached
        location = /sw.js {
            proxy_pass http://frontend;
            add_header Cache-Control "no-cache, no-store, must-revalidate" always;
            add_header Service-Worker-Allowed "/" always;
        }

        # Manifest needs the correct MIME type for PWA install
        location = /manifest.json {
            proxy_pass http://frontend;
            add_header Content-Type "application/manifest+json" always;
            add_header Cache-Control "public, max-age=86400" always;
        }

        location /api/ {
            proxy_pass http://backend;
            proxy_http_version 1.1;
            proxy_set_header Host $host;
            proxy_set_header X-Real-IP $remote_addr;
            proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
            proxy_set_header X-Forwarded-Proto $scheme;
        }

        location / {
            proxy_pass http://frontend;
            proxy_http_version 1.1;
            proxy_set_header Host $host;
        }
    }
}
```

#### Step 5: Mount certificates into nginx container

Edit `docker-compose.yml`. In the `nginx` service add:

```yaml
  nginx:
    ...
    volumes:
      - ./nginx/nginx.conf:/etc/nginx/nginx.conf:ro
      - /etc/letsencrypt:/etc/letsencrypt:ro    # ADD THIS LINE
```

#### Step 6: Update .env

```env
FRONTEND_URL=https://crm.yourdomain.com
VITE_API_URL=https://crm.yourdomain.com
```

#### Step 7: Rebuild and start

```bash
docker compose up -d --build
```

#### Step 8: Set up certificate auto-renewal

```bash
# Test renewal
sudo certbot renew --dry-run

# Add a cron job to auto-renew and restart nginx (runs at 3:30 AM daily)
sudo crontab -e
# Add this line:
30 3 * * * certbot renew --quiet && docker compose -f /home/ubuntu/airfaiba-crm/docker-compose.yml restart nginx
```

---

### Option B — Cloudflare Proxy (Easiest)

If your domain is managed by Cloudflare:

1. Add your server IP as an **A record** with the **orange cloud (proxy) enabled**
2. In Cloudflare dashboard → SSL/TLS → set mode to **Full**
3. No changes needed to the server — Cloudflare handles HTTPS automatically

---

## 4. Google Drive Automatic Backups

The CRM can automatically upload database backups to a Google Drive folder using
a **Service Account** (server-to-server, no user login needed).

### Step 1: Create a Google Cloud Project

1. Open [https://console.cloud.google.com/](https://console.cloud.google.com/)
2. Click **Select project → New Project**
3. Name it (e.g. "Airfaiba CRM Backups") and click **Create**

### Step 2: Enable the Google Drive API

1. Go to **APIs & Services → Library**
2. Search for **Google Drive API** → click **Enable**

### Step 3: Create a Service Account

1. Go to **APIs & Services → Credentials**
2. Click **+ Create Credentials → Service Account**
3. Enter a name (e.g. "crm-backup-agent") → **Create and continue**
4. Skip the optional role step → **Done**
5. Click your new service account → **Keys tab → Add Key → Create new key → JSON**
6. Download the JSON key file and store it securely

### Step 4: Share a Drive Folder with the Service Account

1. Open [https://drive.google.com](https://drive.google.com)
2. Create a folder (e.g. "CRM Backups")
3. Right-click the folder → **Share**
4. Paste the service account `client_email` (e.g. `crm-backup-agent@your-project.iam.gserviceaccount.com`)
5. Set access to **Editor** → **Share**
6. Copy the **Folder ID** from the URL bar:
   ```
   https://drive.google.com/drive/folders/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs
                                          ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
   ```

### Step 5: Set Environment Variables

In `.env`:

```env
# Paste the full JSON as a single line (remove all newlines)
GDRIVE_CREDENTIALS_JSON={"type":"service_account","project_id":"...","private_key":"-----BEGIN RSA PRIVATE KEY-----\n...\n-----END RSA PRIVATE KEY-----\n","client_email":"crm-backup-agent@your-project.iam.gserviceaccount.com",...}

# Paste your folder ID
GDRIVE_FOLDER_ID=1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs

# daily or weekly
GDRIVE_BACKUP_FREQUENCY=daily
```

To convert the JSON file to a single line:
```bash
cat service-account.json | python3 -c "import sys,json; print(json.dumps(json.load(sys.stdin)))"
```

### Step 6: Restart and verify

```bash
docker compose restart backend

# Check logs
docker compose logs backend | grep GDrive
```

Open the CRM → **Backup** page. The Google Drive card should show **"Connected"**.

Click **"⬆ Push Latest to Drive"** to test a manual upload.

### Backup Schedule

| Setting | Behaviour |
|---------|-----------|
| `daily` | Runs every night at 2:00 AM server time |
| `weekly` | Runs every Sunday at 2:00 AM server time |
| `manual` | Never runs automatically; push manually from the Backup page |

Local backups are kept for **30 days** and older files are auto-purged.

---

## 5. Android PWA Installation

The CRM can be installed as a home screen app on Android. This gives:
- A proper app icon on the home screen
- Full-screen launch (no browser address bar)
- Faster loading for cached pages
- Offline support

**Requirement:** The app must be served over **HTTPS** (see Section 3).

### Installation Steps

1. Open **Google Chrome** on your Android device
2. Go to `https://crm.yourdomain.com`
3. Log in with your account
4. An **"Install Airfaiba CRM"** banner appears at the bottom of the screen
5. Tap **Install**
   - Alternatively: tap the **⋮ menu** in Chrome → **"Add to Home screen"**
6. Confirm the system dialog by tapping **Install** or **Add**
7. The app icon now appears on your home screen

### After Installing

- Tap the icon to open the app in full-screen mode (no browser chrome)
- The app remains fully functional in the browser as well
- Long-press the icon to access **Dashboard** and **Leads** shortcuts directly

### If the install banner doesn't appear

1. Ensure you are on HTTPS (not HTTP)
2. Try opening the site in an incognito Chrome tab, then close it
3. Go to Chrome → Settings → Site settings → `crm.yourdomain.com` → **Clear data**
4. Reload the page and log in — the banner should reappear

---

## 6. iOS Installation (Add to Home Screen)

iOS Safari does not show an automatic install banner, but manual installation works:

1. Open **Safari** on your iPhone or iPad (must be Safari, not Chrome on iOS)
2. Navigate to `https://crm.yourdomain.com` and log in
3. Tap the **Share** button (the square with an upward arrow) at the bottom
4. Scroll down in the share sheet and tap **"Add to Home Screen"**
5. Edit the name if desired → tap **Add**
6. The app icon appears on your home screen and opens in full-screen

> Push notifications are not supported via Safari PWA on iOS 15 and earlier.
> iOS 16.4+ supports web push for installed PWAs.

---

## 7. Environment Variables Reference

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `POSTGRES_DB` | ✓ | — | PostgreSQL database name |
| `POSTGRES_USER` | ✓ | — | PostgreSQL username |
| `POSTGRES_PASSWORD` | ✓ | — | PostgreSQL password (use a strong one) |
| `JWT_SECRET` | ✓ | — | Secret for signing JWT tokens (min 32 random chars) |
| `JWT_EXPIRES_IN` | | `7d` | Token expiry duration |
| `FRONTEND_URL` | ✓ | — | Full URL of your app (e.g. `https://crm.yourdomain.com`) |
| `VITE_API_URL` | ✓ | — | Same as FRONTEND_URL (used at frontend build time) |
| `SUPERADMIN_EMAIL` | ✓ | — | Initial superadmin email |
| `SUPERADMIN_PASSWORD` | ✓ | — | Initial superadmin password |
| `SUPERADMIN_NAME` | | `Super Admin` | Initial superadmin display name |
| `BACKUP_DIR` | | `/app/backups` | Directory for local backup files |
| `BACKUP_KEEP_DAYS` | | `30` | Days to keep local backups before auto-purge |
| `GDRIVE_CREDENTIALS_JSON` | | — | Google service account JSON (single line) |
| `GDRIVE_CREDENTIALS` | | — | Path to Google service account JSON file |
| `GDRIVE_FOLDER_ID` | | — | Google Drive folder ID for backups |
| `GDRIVE_BACKUP_FREQUENCY` | | `daily` | `daily`, `weekly`, or `manual` |
| `VAPID_PUBLIC_KEY` | | — | VAPID public key for push notifications |
| `VAPID_PRIVATE_KEY` | | — | VAPID private key for push notifications |

### Generate a strong JWT secret

```bash
openssl rand -hex 32
```

### Generate VAPID keys for push notifications

```bash
docker compose exec backend node -e "
  const webpush = require('web-push');
  const k = webpush.generateVAPIDKeys();
  console.log('VAPID_PUBLIC_KEY=' + k.publicKey);
  console.log('VAPID_PRIVATE_KEY=' + k.privateKey);
"
```

---

## 8. Feature Overview

### User Roles

| Role | Capabilities |
|------|-------------|
| **Superadmin** | All features + system theme, branding, backups, logs, push notifications |
| **Admin** | Lead management, convert/lose leads, manage agents, analytics |
| **Agent** | Create and work own leads, transfers between agents |

### Lead Management

- Full lead pipeline with configurable stages
- **Convert** a lead to trigger commission calculation (admin only)
- **Mark Lost** — requires a reason; stored and displayed as `Lost: <reason>` (admin only)
- **Transfer** leads using a 6-character code (agent-to-agent)
- Filter by stage, search by name or phone
- Export all leads to **CSV** or **Excel (.xlsx)**

### Auto-Refresh

Every page silently refreshes data in the background without interrupting forms:
- Dashboard, Leads, Analytics: every **30 seconds**
- Users, Stages, Packages, Logs: every **30 seconds**
- Settings, About: every **60 seconds**
- Refresh pauses when any modal or form is open

### Branding (Superadmin Only)

- Dark theme and light theme logos (shown based on active theme)
- Square app icon (used in mobile top bar and as browser tab favicon)
- Global theme selection (dark / light) — applies to all users
- Accent colour selection

### Notifications

- Browser push notifications for lead assignments, conversions, transfers
- Notifications sent to relevant agents and all admins

---

## 9. Upgrading

Database migrations run automatically on backend startup. No manual SQL needed.

```bash
cd ~/airfaiba-crm
git pull

# Rebuild only changed services
docker compose build --no-cache backend frontend
docker compose up -d

# Monitor
docker compose logs -f backend
```

---

## 10. Troubleshooting

### Containers won't start

```bash
docker compose ps        # see which containers are failing
docker compose logs -f   # stream all logs
```

### "Cannot connect to database"

Ensure `.env` has `POSTGRES_HOST=postgres` (the Docker service name, not `localhost`).

### Lost button shows alert about missing stage

Go to **Stages** and verify one stage has **"Loss Stage"** enabled (the built-in "Lost"
stage has this by default; if deleted, create a new one and enable the toggle).

### PWA not installable / install banner missing

- Serve the app over **HTTPS** (the install prompt never fires on plain HTTP)
- Use Chrome or Edge on Android (Firefox and Safari on Android don't support PWA install)
- Clear site data in Chrome and reload: ⋮ → Settings → Site settings → `<your domain>` → Clear

### Theme not applying to all users

Superadmin must click **Save Changes** after selecting a theme in Settings → Appearance.
Other users' browsers pick up the new theme within 60 seconds (next background settings fetch).

### Google Drive upload fails

```bash
# Check backend logs for the error
docker compose logs backend | grep -i gdrive
```

Common causes:
- Service account email was not added to the Drive folder with Editor access
- `GDRIVE_FOLDER_ID` is wrong (copy just the ID from the URL, not the full URL)
- `GDRIVE_CREDENTIALS_JSON` contains unescaped newlines — use the Python one-liner above to serialize it

### Push notifications not working

1. App must be on HTTPS
2. Set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` in `.env` and restart backend
3. In Settings → Push Notifications → click **Enable Notifications** → allow in browser
4. Check: `docker compose logs backend | grep push`
