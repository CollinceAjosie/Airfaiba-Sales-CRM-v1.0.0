const express = require("express");
const { body } = require("express-validator");
const {
  listUsers, getPendingAgents, approveAgent, promoteAgent,
  createUser, updateUser, deleteUser, listAgents, getAgentStats,
  uploadDocument, expirePassword
} = require("../controllers/users.controller");
const { authenticate, requireAdmin, requireSuperAdmin } = require("../middleware/auth");

const router = express.Router();
router.use(authenticate);

router.get("/agents",  listAgents);
router.get("/pending", requireAdmin, getPendingAgents);
router.get("/:id/stats", async (req, res, next) => {
  if (req.user.id === parseInt(req.params.id) || ["admin","superadmin"].includes(req.user.role)) return next();
  return res.status(403).json({ error: "Access denied" });
}, getAgentStats);
router.get("/", requireAdmin, listUsers);

// Create — no password field; server generates it
router.post("/", requireAdmin, [
  body("full_name").trim().isLength({ min: 2 }),
  body("email").isEmail().normalizeEmail(),
], createUser);

router.put("/:id", requireAdmin, [
  body("full_name").trim().isLength({ min: 2 }),
  body("email").isEmail().normalizeEmail(),
], updateUser);

router.post("/:id/approve",          requireAdmin,      approveAgent);
router.post("/:id/promote",          requireSuperAdmin, promoteAgent);
router.post("/:id/expire-password",  requireSuperAdmin, expirePassword);
router.post("/:id/documents",        uploadDocument);
router.delete("/:id",                requireAdmin,      deleteUser);

module.exports = router;
