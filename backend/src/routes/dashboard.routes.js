const express = require("express");
const { adminDashboard, agentDashboard } = require("../controllers/dashboard.controller");
const { authenticate, requireAdmin } = require("../middleware/auth");

const router = express.Router();

router.use(authenticate);

router.get("/admin", requireAdmin, adminDashboard);
router.get("/agent", agentDashboard);

module.exports = router;
