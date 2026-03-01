const express = require("express");
const { body } = require("express-validator");
const { listStages, createStage, updateStage, reorderStages, deleteStage } = require("../controllers/stages.controller");
const { authenticate, requireAdmin } = require("../middleware/auth");

const router = express.Router();

router.use(authenticate);

router.get("/", listStages);

router.post(
  "/",
  requireAdmin,
  [body("name").trim().isLength({ min: 1 })],
  createStage
);

router.put(
  "/reorder",
  requireAdmin,
  reorderStages
);

router.put(
  "/:id",
  requireAdmin,
  [body("name").trim().isLength({ min: 1 })],
  updateStage
);

router.delete("/:id", requireAdmin, deleteStage);

module.exports = router;
