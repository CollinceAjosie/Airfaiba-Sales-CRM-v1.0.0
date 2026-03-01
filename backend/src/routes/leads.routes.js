const express = require("express");
const { listLeads, getLead, createLead, updateLead, deleteLead } = require("../controllers/leads.controller");
const { authenticate } = require("../middleware/auth");

const router = express.Router();
router.use(authenticate);
router.get("/", listLeads);
router.get("/:id", getLead);
router.post("/", createLead);
router.put("/:id", updateLead);
router.delete("/:id", deleteLead);
module.exports = router;
