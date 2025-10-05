// backend/routes/withdrawal.js
const express = require("express");
const router = express.Router();

const authMiddleware = require("../middlewares/authMiddleware");
const adminMiddleware = require("../middlewares/adminMiddleware");

const {
  requestWithdrawal,
  getWithdrawalHistory,
  approveWithdrawal,
  rejectWithdrawal,
} = require("../controllers/withdrawalController");

// =============================
// ✅ USER ROUTES
// =============================

// Request a withdrawal
router.post("/request", authMiddleware, requestWithdrawal);

// Get logged-in user's withdrawal history
router.get("/history", authMiddleware, getWithdrawalHistory);

// =============================
// ✅ ADMIN ROUTES
// =============================

// Get ALL withdrawals (Admin dashboard view)
router.get("/", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { PrismaClient } = require("@prisma/client");
    const prisma = new PrismaClient();

    const withdrawals = await prisma.withdrawal.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        user: {
          select: { id: true, email: true, name: true },
        },
      },
    });

    return res.json(
      withdrawals.map((w) => ({
        id: w.id,
        userId: w.userId,
        userEmail: w.user?.email || "Unknown",
        type: "withdrawal",
        amount: w.amount,
        currency: w.currency,
        status: w.status,
        method: w.method,
        account: w.account,
        createdAt: w.createdAt,
      }))
    );
  } catch (err) {
    console.error("❌ Error fetching withdrawals:", err);
    return res.status(500).json({ message: "Failed to fetch withdrawals" });
  }
});

// Approve a withdrawal (Admin only)
router.patch("/:id/approve", authMiddleware, adminMiddleware, approveWithdrawal);

// Reject a withdrawal (Admin only)
router.patch("/:id/reject", authMiddleware, adminMiddleware, rejectWithdrawal);

module.exports = router;
