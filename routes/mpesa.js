const express = require("express");
const router = express.Router();
const authMiddleware = require("../middlewares/authMiddleware");
const mpesaController = require("../controllers/mpesaController");

// M-Pesa STK Push
router.post("/stk-push", authMiddleware, mpesaController.initiateStkPush);

module.exports = router;
