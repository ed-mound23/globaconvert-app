// routes/admin.js
const express = require("express");
const router = express.Router();
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const authMiddleware = require("../middlewares/authMiddleware");

// ✅ Promote user to admin (admin-only)
router.post("/promote", authMiddleware, async (req, res) => {
  try {
    if (!req.user.isAdmin) {
      return res.status(403).json({ message: "Forbidden" });
    }

    const { email } = req.body;
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) return res.status(404).json({ message: "User not found" });

    const updated = await prisma.user.update({
      where: { email },
      data: { isAdmin: true },
    });

    res.json({ message: "✅ User promoted to admin", user: updated });
  } catch (err) {
    console.error("Promote error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

// ✅ Demote user from admin (admin-only)
router.post("/demote", authMiddleware, async (req, res) => {
  try {
    if (!req.user.isAdmin) {
      return res.status(403).json({ message: "Forbidden" });
    }

    const { email } = req.body;
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) return res.status(404).json({ message: "User not found" });

    if (!user.isAdmin) {
      return res.status(400).json({ message: "User is not an admin" });
    }

    const updated = await prisma.user.update({
      where: { email },
      data: { isAdmin: false },
    });

    res.json({ message: "✅ User demoted from admin", user: updated });
  } catch (err) {
    console.error("Demote error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

// ✅ Get all users (admin-only)
router.get("/users", authMiddleware, async (req, res) => {
  try {
    if (!req.user.isAdmin) {
      return res.status(403).json({ message: "Forbidden" });
    }

    const users = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        isAdmin: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    res.json(users);
  } catch (err) {
    console.error("Get users error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

// ✅ Delete user (admin-only)
router.delete("/delete", authMiddleware, async (req, res) => {
  try {
    if (!req.user.isAdmin) {
      return res.status(403).json({ message: "Forbidden" });
    }

    const { email } = req.body;
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) return res.status(404).json({ message: "User not found" });

    await prisma.user.delete({ where: { email } });

    res.json({ message: `🗑️ User with email ${email} deleted successfully` });
  } catch (err) {
    console.error("Delete error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

// ✅ Get all transactions (admin-only)
router.get("/transactions", authMiddleware, async (req, res) => {
  try {
    if (!req.user.isAdmin) {
      return res.status(403).json({ message: "Forbidden" });
    }

    const transactions = await prisma.transaction.findMany({
      include: {
        user: {
          select: { id: true, name: true, email: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json(transactions);
  } catch (err) {
    console.error("Get transactions error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
