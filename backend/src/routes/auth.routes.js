const express = require("express");
const { body } = require("express-validator");
const { login, logout, me, createFirstAdmin, agentSignup } = require("../controllers/auth.controller");
const { authenticate } = require("../middleware/auth");

const router = express.Router();

router.post("/login", [body("email").isEmail().normalizeEmail(), body("password").isLength({ min:1 })], login);
router.post("/logout", logout);
router.get("/me", authenticate, me);
router.post("/setup", [
  body("full_name").trim().isLength({ min:2 }),
  body("email").isEmail().normalizeEmail(),
  body("password").isLength({ min:8 }),
], createFirstAdmin);
router.post("/signup", [
  body("full_name").trim().isLength({ min:2 }).withMessage("Full name required"),
  body("email").isEmail().normalizeEmail().withMessage("Valid email required"),
  body("password").isLength({ min:8 }).withMessage("Password min 8 characters"),
  body("phone").trim().isLength({ min:5 }).withMessage("Phone number required"),
  body("id_number").trim().isLength({ min:3 }).withMessage("ID number required"),
], agentSignup);

module.exports = router;
