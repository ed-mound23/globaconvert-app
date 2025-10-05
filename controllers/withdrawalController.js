const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const bcrypt = require("bcryptjs");
const logActivity = require("../services/activityLogger");

// POST /api/withdrawals/request (User initiates a withdrawal)
exports.requestWithdrawal = async (req, res) => {
  try {
    const { amount, currency, method, pin, otp, account } = req.body;

    // Basic request validation
    if (!amount || !method || !pin) {
      return res.status(400).json({
        message: "Amount, method, and PIN are required",
      });
    }

    // Load user
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
    });
    if (!user) return res.status(404).json({ message: "User not found" });

    // Ensure user has a stored wallet PIN
    if (!user.walletPin) {
      return res.status(400).json({ message: "No PIN is set for this account" });
    }

    // --- PIN CHECK (robust: hashed or plaintext) ---
    console.log("[withdrawal] checking PIN for user:", user.id, user.email);

    let pinOk = false;
    try {
      pinOk = await bcrypt.compare(String(pin), String(user.walletPin));
    } catch (_) {
      // ignore; fallback below
    }
    if (!pinOk) {
      pinOk = String(user.walletPin) === String(pin);
    }
    if (!pinOk) {
      return res.status(403).json({ message: "Incorrect PIN" });
    }
    // --- END PIN CHECK ---

    // Optional OTP check
    if (user.otp && otp && otp !== user.otp) {
      return res.status(403).json({ message: "Invalid OTP" });
    }

    // Load wallet (needed for balance + default currency)
    const wallet = await prisma.wallet.findUnique({
      where: { userId: user.id },
    });
    if (!wallet) {
      return res.status(404).json({ message: "Wallet not found" });
    }

    // Default currency to wallet currency if not provided
    const finalCurrency = currency || wallet.currency;

    // Balance check
    if (Number(wallet.balance) < Number(amount)) {
      return res.status(400).json({ message: "Insufficient wallet balance" });
    }

    // Deduct amount temporarily (will restore if rejected)
    await prisma.wallet.update({
      where: { userId: user.id },
      data: { balance: Number(wallet.balance) - Number(amount) },
    });

    // Create withdrawal (pending approval)
    const withdrawal = await prisma.withdrawal.create({
      data: {
        userId: user.id,
        amount: Number(amount),
        currency: finalCurrency,
        method,
        account: account || null,
        status: "pending",
      },
    });

    // Activity log
    await logActivity({
      userId: user.id,
      action: "Requested withdrawal",
      metadata: `Amount: ${amount}, Currency: ${finalCurrency}, Method: ${method}`,
    });

    return res.status(201).json({
      message: "Withdrawal request submitted and pending admin approval",
      withdrawal,
    });
  } catch (err) {
    console.error("Withdrawal error:", err);
    return res.status(500).json({ message: "Server error" });
  }
};

// GET /api/withdrawals/history (User views their withdrawal history)
exports.getWithdrawalHistory = async (req, res) => {
  try {
    const withdrawals = await prisma.withdrawal.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: "desc" },
    });

    return res.json({ withdrawals });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Failed to fetch withdrawal history" });
  }
};

// GET /api/withdrawals/all (Admin views ALL withdrawals)
exports.getAllWithdrawals = async (req, res) => {
  try {
    const withdrawals = await prisma.withdrawal.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
          },
        },
      },
    });

    const formatted = withdrawals.map((w) => ({
      id: w.id,
      amount: w.amount,
      currency: w.currency,
      status: w.status,
      method: w.method,
      account: w.account,
      createdAt: w.createdAt,
      userEmail: w.user?.email || "Unknown",
      userName: w.user?.name || "Unknown",
    }));

    return res.json(formatted);
  } catch (err) {
    console.error("Admin fetch withdrawals error:", err);
    return res.status(500).json({ message: "Failed to fetch withdrawals" });
  }
};

// ========================= ADMIN APPROVAL =========================

// PATCH /api/withdrawals/:id/approve (Admin approves withdrawal)
exports.approveWithdrawal = async (req, res) => {
  try {
    const withdrawalId = req.params.id;

    const withdrawal = await prisma.withdrawal.findUnique({
      where: { id: withdrawalId },
    });
    if (!withdrawal)
      return res.status(404).json({ message: "Withdrawal not found" });

    if (withdrawal.status !== "pending")
      return res.status(400).json({ message: "Already processed" });

    const updated = await prisma.withdrawal.update({
      where: { id: withdrawalId },
      data: {
        status: "approved",
        adminId: req.user.id,
      },
    });

    await logActivity({
      userId: req.user.id,
      action: "Approved withdrawal",
      metadata: `Withdrawal ID: ${withdrawalId}, User ID: ${withdrawal.userId}`,
    });

    return res.json({ message: "Withdrawal approved", withdrawal: updated });
  } catch (err) {
    console.error("Approval error:", err);
    return res.status(500).json({ message: "Server error" });
  }
};

// PATCH /api/withdrawals/:id/reject (Admin rejects withdrawal and refunds)
exports.rejectWithdrawal = async (req, res) => {
  try {
    const withdrawalId = req.params.id;
    const { reason } = req.body || {};

    const withdrawal = await prisma.withdrawal.findUnique({
      where: { id: withdrawalId },
    });
    if (!withdrawal) {
      return res.status(404).json({ message: "Withdrawal not found" });
    }
    if (withdrawal.status !== "pending") {
      return res.status(400).json({ message: "Already processed" });
    }

    const wallet = await prisma.wallet.update({
      where: { userId: withdrawal.userId },
      data: { balance: { increment: Number(withdrawal.amount) } },
    });

    const updatedWithdrawal = await prisma.withdrawal.update({
      where: { id: withdrawalId },
      data: {
        status: "rejected",
        reason: reason || "No reason provided",
        adminId: req.user.id,
      },
    });

    await logActivity({
      userId: withdrawal.userId,
      action: "Withdrawal rejected",
      status: "FAILED",
      amount: withdrawal.amount,
      metadata: {
        withdrawalId,
        currency: withdrawal.currency,
        reason: reason || "No reason provided",
      },
    });

    await prisma.transaction.create({
      data: {
        type: "refund",
        amount: Number(withdrawal.amount),
        currency: withdrawal.currency,
        userId: withdrawal.userId,
        walletId: wallet.id,
        description: "Withdrawal rejected (refund)",
      },
    });

    return res.json({
      message: "Withdrawal rejected and refunded",
      withdrawal: updatedWithdrawal,
    });
  } catch (err) {
    console.error("Rejection error:", err);
    return res.status(500).json({ message: "Server error" });
  }
};

const { sendEmail } = require("../services/emailService");
const withdrawalTemplate = require("../services/emailTemplates/withdrawalTemplate");
const approvalTemplate = require("../services/emailTemplates/approvalTemplate");
const otpTemplate = require("../services/emailTemplates/otpTemplate");

async function sendWithdrawalSubmittedEmail(user, amount, currency) {
  return sendEmail(
    user.email,
    "Withdrawal Submitted 💸",
    `Hi ${user.name}, your withdrawal of ${amount} ${currency} has been submitted.`,
    withdrawalTemplate(user.name, amount, currency)
  );
}

async function sendWithdrawalStatusEmail(user, amount, currency, status) {
  return sendEmail(
    user.email,
    "Withdrawal Status Update 🔔",
    `Hi ${user.name}, your withdrawal of ${amount} ${currency} is ${status}.`,
    approvalTemplate(user.name, amount, currency, status)
  );
}

async function sendOtpEmail(user, otpCode) {
  return sendEmail(
    user.email,
    "Your OTP Code 🔐",
    `Hi ${user.name}, your OTP is ${otpCode}`,
    otpTemplate(user.name, otpCode)
  );
}

exports.sendWithdrawalSubmittedEmail = sendWithdrawalSubmittedEmail;
exports.sendWithdrawalStatusEmail = sendWithdrawalStatusEmail;
exports.sendOtpEmail = sendOtpEmail;
