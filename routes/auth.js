// routes/auth.js
const express = require("express");
const router = express.Router();

const authController = require("../controllers/authController");
console.log("AuthController exports:", authController);

const authMiddleware = require("../middlewares/authMiddleware");

// === Public routes ===
router.post("/register", authController.register);
router.post("/login", authController.login);

// 📌 Resend verification email
router.post("/resend-verification", authController.resendVerification);

// === Protected routes ===
router.post("/update-profile", authMiddleware, authController.updateUserProfile);

// === Password Management Routes ===

// 📌 Request Password Reset (send reset link/token via email)
router.post("/request-password-reset", authController.requestPasswordReset);

// 📌 Reset Password (using token from email)
router.post("/reset-password", authController.resetPassword);

// 📌 Change Password (logged-in users only)
router.post("/change-password", authMiddleware, authController.changePassword);

module.exports = router;
