const express = require("express");
const { authenticate } = require("../middleware/auth");
const { initiateTransfer, acceptTransfer, cancelTransfer, listTransfers, getLeadTransfer, getTransferCode } = require("../controllers/transfers.controller");

const router = express.Router();
router.use(authenticate);
router.get("/", listTransfers);
router.post("/initiate", initiateTransfer);
router.post("/accept", acceptTransfer);
router.delete("/:id", cancelTransfer);
router.get("/lead/:lead_id", getLeadTransfer);
router.get("/:id/code", getTransferCode);
module.exports = router;
