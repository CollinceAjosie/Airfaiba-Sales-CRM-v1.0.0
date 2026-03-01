const express = require("express");
const { body } = require("express-validator");
const { listPackages, createPackage, updatePackage, deletePackage } = require("../controllers/packages.controller");
const { authenticate, requireAdmin } = require("../middleware/auth");

const router = express.Router();

router.use(authenticate);

router.get("/", listPackages);

router.post(
  "/",
  requireAdmin,
  [
    body("name").trim().isLength({ min: 1 }),
    body("price").isFloat({ min: 0 }),
    body("commission_amount").isFloat({ min: 0 }),
  ],
  createPackage
);

router.put(
  "/:id",
  requireAdmin,
  [
    body("name").trim().isLength({ min: 1 }),
    body("price").isFloat({ min: 0 }),
    body("commission_amount").isFloat({ min: 0 }),
  ],
  updatePackage
);

router.delete("/:id", requireAdmin, deletePackage);

module.exports = router;
