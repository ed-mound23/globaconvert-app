const express = require("express");
const router = express.Router();
const billPayController = require("../controllers/billpayController");
const authMiddleware = require("../middlewares/authMiddleware");

// Protected routes
router.post("/pay", authMiddleware, billPayController.payBill);
router.get("/providers", authMiddleware, billPayController.getProviders);
router.get("/history", authMiddleware, billPayController.getHistory); 
module.exports = router;
