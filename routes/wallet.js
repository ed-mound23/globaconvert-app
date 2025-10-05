const express = require("express");
const router = express.Router();
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const authMiddleware = require("../middlewares/authMiddleware");
const walletController = require("../controllers/walletController");

// ✅ Create wallet manually
router.post("/create", authMiddleware, walletController.createWallet);

// ✅ Get wallet details
router.get("/", authMiddleware, walletController.getWallet);

// ✅ Get wallet balance
router.get("/balance", authMiddleware, walletController.getBalance);

// ✅ Send money to another user
router.post("/send", authMiddleware, walletController.sendMoney);

router.post("/billpay", authMiddleware, walletController.billPay);


// ✅ Convert currency
router.post("/convert", authMiddleware, walletController.convertCurrency);

// ✅ TEMP: Fund wallet manually for testing
router.post("/fund", authMiddleware, async (req, res) => {
  const { amount } = req.body;


  if (!amount || amount <= 0) {
    return res.status(400).json({ message: "Invalid amount" });
  }

  try {
    const userId = req.user.id;
    const currencyCode = "KES"; // ✅ Keep consistent currency code

    // 🟡 Check if wallet exists
    let wallet = await prisma.wallet.findFirst({
      where: { user: { id: userId } },
    });

    if (!wallet) {
      // 🆕 Create wallet if missing
      wallet = await prisma.wallet.create({
        data: {
          balance: amount,
          currency: currencyCode,
          user: { connect: { id: userId } },
        },
      });
    } else {
      // 💰 Fund existing wallet
      wallet = await prisma.wallet.update({
        where: { id: wallet.id },
        data: {
          balance: { increment: amount },
        },
      });
    }

    // 📜 Record the transaction
    await prisma.transaction.create({
      data: {
        userId,
        walletId: wallet.id,
        type: "FUND",
        amount,
        currency: currencyCode, // ✅ Store correct code
        status: "SUCCESS",
        description: "Manual wallet funding",
      },
    });

    res.json({ message: "Wallet funded successfully", wallet });
  } catch (err) {
    console.error("❌ FUNDING ERROR:", err);
    res.status(500).json({ message: "Error funding wallet" });
  }
});

// 🆕 Get transaction history
router.get("/transactions/history", authMiddleware, walletController.getTransactionHistory);
router.get("/transactions/pdf", authMiddleware, walletController.generateTransactionPDF);




module.exports = router;
