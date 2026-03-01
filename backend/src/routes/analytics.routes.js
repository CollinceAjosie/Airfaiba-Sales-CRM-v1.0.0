const express = require("express");
const { adminAnalytics, agentAnalytics } = require("../controllers/analytics.controller");
const { authenticate, requireAdmin } = require("../middleware/auth");

const router = express.Router();
router.use(authenticate);

router.get("/admin", requireAdmin, adminAnalytics);
router.get("/agent", agentAnalytics);

module.exports = router;
