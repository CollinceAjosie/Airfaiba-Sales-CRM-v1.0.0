const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const { migrate } = require("./db/migrate");
const { startInactivityChecker } = require("./lib/inactivityChecker");
const { scheduleDailyBackup } = require("./lib/backup");
const { upgradeSuperAdmin } = require("./db/upgrade-superadmin");

const authRoutes = require("./routes/auth.routes");
const usersRoutes = require("./routes/users.routes");
const leadsRoutes = require("./routes/leads.routes");
const stagesRoutes = require("./routes/stages.routes");
const packagesRoutes = require("./routes/packages.routes");
const settingsRoutes = require("./routes/settings.routes");
const dashboardRoutes = require("./routes/dashboard.routes");

const app = express();
const PORT = process.env.PORT || 4000;

// Middleware
app.use(cors({
  origin: process.env.FRONTEND_URL || "http://localhost",
  credentials: true,
}));
app.use(express.json());
app.use(cookieParser());

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/users", usersRoutes);
app.use("/api/leads", leadsRoutes);
app.use("/api/stages", stagesRoutes);
app.use("/api/packages", packagesRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/analytics", require("./routes/analytics.routes"));
app.use("/api/push", require("./routes/push.routes"));
app.use("/api/transfers", require("./routes/transfers.routes"));
app.use("/api/logs",   require("./routes/logs.routes"));
app.use("/api/backup", require("./routes/backup.routes"));

app.get("/api/health", (req, res) => res.json({ status: "ok" }));

// 404
app.use((req, res) => res.status(404).json({ error: "Route not found" }));

// Error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: "Internal server error" });
});

async function start() {
  try {
    await migrate();
    await upgradeSuperAdmin();
    startInactivityChecker();
    scheduleDailyBackup();
    app.listen(PORT, () => {
      console.log(`Backend running on port ${PORT}`);
    });
  } catch (err) {
    console.error("Failed to start server:", err);
    process.exit(1);
  }
}

start();
