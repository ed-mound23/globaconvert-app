 const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const walletService = require("../services/walletService");
const axios = require("axios");
const PDFDocument = require("pdfkit");
const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const { sendEmail } = require("../services/emailService");
const pinResetTemplate = require("../services/emailTemplates/pinResetTemplate");

const stripeService = require("../services/stripeService");
const flutterwaveService = require("../services/flutterwaveService");
const bankService = require("../services/bankService");
const mpesaController = require("./mpesaController");
const { PassThrough } = require("stream");


// 🆕 Create wallet manually (with PIN)
exports.createWallet = async (req, res) => {
  try {
    const userId = req.user.id;
    const { walletPin } = req.body;

    if (!walletPin || walletPin.length !== 4) {
      return res.status(400).json({ message: "Wallet PIN is required (4 digits)" });
    }

    const existingWallet = await prisma.user.findUnique({
      where: { id: userId },
      include: { wallet: true },
    });

    if (existingWallet.wallet) {
      return res.status(400).json({ message: "Wallet already exists" });
    }

    const hashedPin = await bcrypt.hash(walletPin, 10);

    const newWallet = await prisma.wallet.create({
      data: {
        balance: 0,
        currency: "USD",
        pin: hashedPin,
        user: { connect: { id: userId } },
      },
    });

    await prisma.user.update({
      where: { id: userId },
      data: { walletId: newWallet.id },
    });

    res.status(201).json({
      message: "Wallet successfully created",
      wallet: { ...newWallet, pin: undefined }, // hide pin
    });
  } catch (error) {
    console.error("Wallet creation error:", error);
    res.status(500).json({ message: "Failed to create wallet", error });
  }
};


// 🪙 Get wallet details (auto-create if not found)
exports.getWallet = async (req, res) => {
  try {
    let user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: { wallet: true },
    });

    if (!user.wallet) {
      const newWallet = await prisma.wallet.create({
        data: {
          balance: 0,
          currency: "KES",
          pin: await bcrypt.hash("0000", 10), // default pin if auto-created
          user: { connect: { id: user.id } },
        },
      });

      await prisma.user.update({
        where: { id: user.id },
        data: { walletId: newWallet.id },
      });

      user.wallet = newWallet;
    }

    res.json({ ...user.wallet, pin: undefined });
  } catch (error) {
    res.status(500).json({ message: "Server error", error });
  }
};

// 🔁 Convert currency (using USD as pivot for safe
exports.convertCurrency = async (req, res) => {
  try {
    const { targetCurrency, amount } = req.body;

    if (!targetCurrency || !amount || amount <= 0) {
      return res.status(400).json({ message: "Invalid conversion request" });
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: { wallet: true },
    });

    if (!user?.wallet) {
      return res.status(404).json({ message: "Wallet not found" });
    }

    // 🛠 Normalize currency codes
    function normalizeCurrency(input) {
      if (!input) return null;

      const map = {
        "UNITED STATES": "USD",
        "USA": "USD",
        "KENYA": "KES",
        "EUROPE": "EUR",
        "BRITAIN": "GBP",
        "UK": "GBP",
        "JAPAN": "JPY",
        "CHINA": "CNY",
      };

      const upper = input.toUpperCase().trim();
      return map[upper] || upper;
    }

    const baseCurrency = normalizeCurrency(user.wallet.currency);
    const finalTargetCurrency = normalizeCurrency(targetCurrency);
    const apiKey = process.env.CURRENCYFREAKS_API_KEY;

    // 🔎 Debug logs
    console.log("🔎 Conversion request received:");
    console.log("   Base currency (from wallet):", baseCurrency);
    console.log("   Target currency (from body):", finalTargetCurrency);
    console.log("   Amount:", amount);

    // ✅ Build symbols (exclude USD if present, since default base = USD on free tier)
    let symbols = [baseCurrency, finalTargetCurrency]
      .filter((c) => c && c !== "USD")
      .join(",");

    // ❌ Removed &base=USD (unsupported in free plan)
    const url = `https://api.currencyfreaks.com/latest?apikey=${apiKey}&symbols=${symbols}`;
    console.log("   Request URL:", url);

    const response = await axios.get(url);

    // 📝 Log raw API response for debugging
    console.log("📊 Raw API response:", JSON.stringify(response.data, null, 2));

    const rates = response.data.rates;

    const usdToBase =
      baseCurrency === "USD" ? 1 : parseFloat(rates[baseCurrency]);
    const usdToTarget =
      finalTargetCurrency === "USD" ? 1 : parseFloat(rates[finalTargetCurrency]);

    if (!usdToBase || !usdToTarget) {
      return res
        .status(400)
        .json({ message: "Failed to fetch exchange rates" });
    }

    if (user.wallet.balance < amount) {
      return res.status(400).json({ message: "Insufficient balance" });
    }

    // 🔄 Convert: base → USD → target
    const amountInUSD = amount / usdToBase;
    const convertedAmount = amountInUSD * usdToTarget;

    // 💰 Update wallet
    const updatedWallet = await prisma.wallet.update({
      where: { id: user.wallet.id },
      data: {
        balance: user.wallet.balance - amount + convertedAmount,
        currency: finalTargetCurrency,
      },
    });

    // 📝 Log transaction
    await prisma.transaction.create({
      data: {
        userId: req.user.id,
        walletId: updatedWallet.id,
        amount: convertedAmount,
        currency: finalTargetCurrency,
        type: "CURRENCY_CONVERSION",
        status: "SUCCESS",
        description: `Converted ${amount} ${baseCurrency} to ${convertedAmount.toFixed(
          2
        )} ${finalTargetCurrency}`,
      },
    });

    res.json({
      message: "Currency converted successfully",
      oldCurrency: baseCurrency,
      newCurrency: finalTargetCurrency,
      rate: usdToTarget / usdToBase,
      originalAmount: amount,
      convertedAmount,
      wallet: updatedWallet,
    });
  } catch (error) {
    console.error("❌ Currency conversion error:", error.message);
    res
      .status(400)
      .json({ message: "Conversion failed", error: error.message });
  }
};



// 💰 Get wallet balance
exports.getBalance = async (req, res) => {
  try {
    let user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: { wallet: true },
    });

    if (!user.wallet) {
      const wallet = await prisma.wallet.create({
        data: {
          balance: 0,
          currency: "KES",
          pin: await bcrypt.hash("0000", 10),
          user: { connect: { id: user.id } },
        },
      });

      await prisma.user.update({
        where: { id: user.id },
        data: { walletId: wallet.id },
      });

      user.wallet = wallet;
    }

    res.json({
      balance: user.wallet.balance,
      currency: user.wallet.currency,
    });
  } catch (err) {
    res.status(500).json({ message: "Error retrieving wallet" });
  }
};


// 💸 Send money (PIN check)
exports.sendMoney = async (req, res) => {
  let { recipientEmail, amount, walletPin } = req.body;

  console.log("📩 Incoming request body:", req.body);

  amount = parseFloat(amount);

  if (!recipientEmail || isNaN(amount) || amount <= 0) {
    return res.status(400).json({ message: "Invalid data" });
  }

  try {
    const sender = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: { wallet: true },
    });

    if (!sender?.wallet) {
      return res.status(400).json({ message: "Sender wallet not found" });
    }

    const validPin = await bcrypt.compare(walletPin, sender.walletPin);
    if (!validPin) {
      return res.status(400).json({ message: "Invalid wallet PIN" });
    }

    const recipient = await prisma.user.findUnique({
      where: { email: recipientEmail },
      include: { wallet: true },
    });

    if (!recipient) {
      return res.status(404).json({ message: "Recipient not found" });
    }

    if (!recipient.wallet) {
      const newWallet = await prisma.wallet.create({
        data: {
          balance: 0,
          currency: "KES",
          user: { connect: { id: recipient.id } },
        },
      });

      await prisma.user.update({
        where: { id: recipient.id },
        data: { walletId: newWallet.id },
      });

      recipient.wallet = newWallet;
    }

    if (sender.wallet.balance < amount) {
      return res.status(400).json({ message: "Insufficient balance" });
    }

    // ✅ Fee & Net
    const fee = Number((amount * 0.005).toFixed(6));
    const netAmount = Number((amount - fee).toFixed(6));

    // ✅ Get system wallet
    const SYSTEM_WALLET_ID = process.env.SYSTEM_WALLET_ID;
    const systemWallet = await prisma.wallet.findUnique({
      where: { id: SYSTEM_WALLET_ID },
    });
    if (!systemWallet?.userId) {
      return res.status(500).json({ message: "System wallet not properly configured" });
    }

    // ✅ Update balances
    await prisma.wallet.update({
      where: { id: sender.wallet.id },
      data: { balance: { decrement: amount } },
    });

    await prisma.wallet.update({
      where: { id: recipient.wallet.id },
      data: { balance: { increment: netAmount } },
    });

    await prisma.wallet.update({
      where: { id: SYSTEM_WALLET_ID },
      data: { balance: { increment: fee } },
    });

    // ✅ Record transactions individually
    await prisma.transaction.create({
      data: {
        userId: sender.id,
        walletId: sender.wallet.id,
        amount,
        currency: sender.wallet.currency,
        type: "TRANSFER_SENT",
        status: "SUCCESS",
        description: `Sent ${amount} to ${recipientEmail}`,
      },
    });

    await prisma.transaction.create({
      data: {
        userId: recipient.id,
        walletId: recipient.wallet.id,
        amount: netAmount,
        currency: recipient.wallet.currency,
        type: "TRANSFER_RECEIVED",
        status: "SUCCESS",
        description: `Received ${netAmount} from ${sender.email}`,
      },
    });

    if (fee > 0) {
      await prisma.transaction.create({
        data: {
          userId: systemWallet.userId,
          walletId: SYSTEM_WALLET_ID,
          amount: fee,
          currency: sender.wallet.currency,
          type: "FEE_COLLECTED",
          status: "SUCCESS",
          description: `Collected ${fee} fee from transfer by ${sender.email}`,
        },
      });
    }

    res.json({
      message: "Transfer successful",
      sent: amount,
      received: netAmount,
      feeTaken: fee,
    });
  } catch (err) {
    console.error("🔥 Error in sendMoney:", err);
    res.status(500).json({ message: "Transfer failed" });
  }
};




// 📄 Get transaction history
exports.getTransactionHistory = async (req, res) => {
  try {
    const userId = req.user.id;

    const transactions = await prisma.transaction.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });

    return res.status(200).json({
      success: true,
      count: transactions.length,
      data: transactions,
    });
  } catch (error) {
    console.error("Transaction history error:", error);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};


// === Deposit (only one function now) ===
exports.fundWallet = async (req, res) => {
  try {
    const { amount, currency, method, details, walletPin } = req.body;
    const userId = req.user.id;

    const wallet = await prisma.wallet.findFirst({ where: { userId } });
    if (!wallet) return res.status(404).json({ message: "Wallet not found" });

    const validPin = await bcrypt.compare(walletPin, wallet.pin);
    if (!validPin) return res.status(400).json({ message: "Invalid wallet PIN" });

    let response;
    switch (method) {
      case "mpesa":
        return mpesaController.deposit(req, res);
      case "stripe":
        response = await stripeService.deposit(userId, amount, currency, details);
        break;
      case "flutterwave":
        response = await flutterwaveService.deposit(userId, amount, currency, details);
        break;
      case "bank":
        response = await bankService.deposit(userId, amount, currency, details);
        break;
      default:
        return res.status(400).json({ message: "Unsupported deposit method" });
    }

    res.json({ success: true, data: response });
  } catch (err) {
    console.error("Deposit error:", err);
    res.status(500).json({ message: err.message || "Deposit failed" });
  }
};


// === Withdraw (PIN check) ===
exports.withdrawWallet = async (req, res) => {
  try {
    const { amount, currency, method, details, walletPin } = req.body;
    const userId = req.user.id;

    const wallet = await prisma.wallet.findFirst({ where: { userId } });
    if (!wallet) return res.status(404).json({ message: "Wallet not found" });

    const validPin = await bcrypt.compare(walletPin, wallet.pin);
    if (!validPin) return res.status(400).json({ message: "Invalid wallet PIN" });

    let response;
    switch (method) {
      case "mpesa":
        return mpesaController.withdraw(req, res);
      case "stripe":
        response = await stripeService.withdraw(userId, amount, currency, details);
        break;
      case "flutterwave":
        response = await flutterwaveService.withdraw(userId, amount, currency, details);
        break;
      case "bank":
        response = await bankService.withdraw(userId, amount, currency, details);
        break;
      default:
        return res.status(400).json({ message: "Unsupported withdrawal method" });
    }

    res.json({ success: true, data: response });
  } catch (err) {
    console.error("Withdrawal error:", err);
    res.status(500).json({ message: err.message || "Withdrawal failed" });
  }
};


// 📄 Generate a branded PDF of transactions
exports.generateTransactionPDF = async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: { transactions: true, wallet: true }
    });

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const publicDir = path.join(__dirname, "../public");
    if (!fs.existsSync(publicDir)) {
      fs.mkdirSync(publicDir, { recursive: true });
    }

    const ONE_HOUR = 60 * 60 * 1000;
    fs.readdirSync(publicDir).forEach(file => {
      if (file.startsWith("transactions_") && file.endsWith(".pdf")) {
        const filePath = path.join(publicDir, file);
        const stats = fs.statSync(filePath);
        if (Date.now() - stats.mtimeMs > ONE_HOUR) {
          fs.unlinkSync(filePath);
        }
      }
    });

    const fileName = `transactions_${Date.now()}.pdf`;
    const filePath = path.join(publicDir, fileName);
    const logoPath = path.join(publicDir, "logo.png");

    const doc = new PDFDocument({ margin: 50 });
    const passthrough = new PassThrough();
    doc.pipe(passthrough);
    passthrough.pipe(fs.createWriteStream(filePath));

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", "inline");
    doc.pipe(res);

    if (fs.existsSync(logoPath)) {
      doc.image(logoPath, 50, 45, { width: 60 });
    }
    doc
      .fillColor("#003366")
      .fontSize(24)
      .text("GloboConvert", 120, 50, { align: "left" })
      .fontSize(10)
      .fillColor("gray")
      .text(`Generated on: ${new Date().toLocaleString()}`, 200, 65, { align: "right" })
      .moveDown();

    doc.moveTo(50, 100).lineTo(550, 100).stroke();

    doc
      .fillColor("black")
      .fontSize(14)
      .text(`Account Holder: ${user.name}`)
      .text(`Email: ${user.email}`)
      .text(`Wallet Balance: ${user.wallet?.balance || 0} ${user.wallet?.currency || ""}`)
      .moveDown();

    const drawTableHeader = () => {
      doc.fontSize(12).fillColor("#003366").text("Transactions", { underline: true }).moveDown();
      const headerY = doc.y;
      doc.fontSize(10).fillColor("black");
      doc.text("Date", 50, headerY);
      doc.text("Type", 150, headerY);
      doc.text("Amount", 250, headerY, { width: 90, align: "right" });
      doc.text("Currency", 350, headerY, { width: 90, align: "center" });
      doc.text("Status", 450, headerY, { width: 90, align: "center" });
      doc.moveTo(50, headerY + 15).lineTo(550, headerY + 15).stroke();
      return headerY + 25;
    };

    let y = drawTableHeader();
    const rowHeight = 20;

    user.transactions.forEach((tx, index) => {
      if (y + rowHeight > doc.page.height - 50) {
        doc.addPage();
        y = drawTableHeader();
      }

      if (index % 2 === 0) {
        doc.rect(50, y - 2, 500, rowHeight).fillOpacity(0.1).fill("#dce6f1").fillOpacity(1);
      }

      doc.fillColor("black");
      doc.text(new Date(tx.createdAt).toLocaleDateString(), 50, y);
      doc.text(tx.type, 150, y);
      doc.text(tx.amount.toFixed(2), 250, y, { width: 90, align: "right" });
      doc.text(tx.currency, 350, y, { width: 90, align: "center" });
      doc.text(tx.status, 450, y, { width: 90, align: "center" });
      y += rowHeight;
    });

    doc.moveDown(2);
    doc.fontSize(10).fillColor("gray")
      .text("GloboConvert - Your Global Currency Partner", 50, doc.page.height - 50, { align: "center", width: 500 });

    doc.end();

  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to generate PDF" });
  }
};


// === Bill Pay ===
exports.billPay = async (req, res) => {
  try {
    const { amount, currency, providerId, accountNumber, description, walletPin } = req.body;
    const userId = req.user.id;

    const wallet = await prisma.wallet.findUnique({ where: { userId } });
    if (!wallet) return res.status(404).json({ message: "Wallet not found" });

    const validPin = await bcrypt.compare(walletPin, wallet.pin);
    if (!validPin) return res.status(400).json({ message: "Invalid wallet PIN" });

    if (wallet.balance < amount) {
      return res.status(400).json({ message: "Insufficient balance" });
    }

    const updatedWallet = await prisma.wallet.update({
      where: { id: wallet.id },
      data: { balance: { decrement: amount } },
    });

    const fee = (amount * 0.01);
    const tx = await prisma.transaction.create({
      data: {
        type: "billpay",
        amount,
        currency,
        fee,
        providerId,
        description: description || `Bill Payment to ${providerId} - ${accountNumber}`,
        status: "PENDING",
        userId,
        walletId: wallet.id,
      },
    });

    await prisma.transaction.update({
      where: { id: tx.id },
      data: { status: "SUCCESS" },
    });

    res.json({
      message: "Bill payment processed successfully",
      transaction: tx,
      wallet: updatedWallet,
    });

  } catch (err) {
    console.error("BillPay error:", err);
    res.status(500).json({ message: "Internal server error" });
  }
};


// === PIN Reset Flow ===

// 1️⃣ Request PIN reset
exports.requestPinReset = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ message: "Email is required" });

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(404).json({ message: "User not found" });

    const otp = crypto.randomBytes(3).toString("hex").toUpperCase();
    const expiry = new Date(Date.now() + 15 * 60 * 1000);

    await prisma.user.update({
      where: { email },
      data: { pinResetToken: otp, pinResetTokenExpiry: expiry },
    });

    await sendEmail(
      user.email,
      "Wallet PIN Reset Request 🔑",
      `Hi ${user.name}, use this code to reset your wallet PIN: ${otp}`,
      pinResetTemplate(user.name, otp)
    );

    res.json({ message: "PIN reset code sent to email" });
  } catch (err) {
    console.error("PIN reset request error:", err);
    res.status(500).json({ message: "Error requesting PIN reset" });
  }
};


// 2️⃣ Reset PIN with OTP
exports.resetPin = async (req, res) => {
  try {
    const { email, otp, newPin } = req.body;
    if (!email || !otp || !newPin) {
      return res.status(400).json({ message: "Email, OTP, and new PIN are required" });
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.pinResetToken || !user.pinResetTokenExpiry) {
      return res.status(400).json({ message: "Invalid or expired reset request" });
    }

    if (new Date() > user.pinResetTokenExpiry) {
      return res.status(400).json({ message: "Reset token expired" });
    }

    if (user.pinResetToken !== otp) {
      return res.status(400).json({ message: "Invalid reset code" });
    }

    const hashedPin = await bcrypt.hash(String(newPin), 10);

    await prisma.user.update({
      where: { email },
      data: {
        pin: hashedPin,
        pinResetToken: null,
        pinResetTokenExpiry: null,
      },
    });

    res.json({ message: "Wallet PIN reset successfully" });
  } catch (err) {
    console.error("PIN reset error:", err);
    res.status(500).json({ message: "Error resetting PIN" });
  }
};

exports.getWallet = async (req, res) => {
  try {
    console.log("👉 Fetching wallet for user:", req.user.id);

    const wallet = await prisma.wallet.findUnique({
      where: { userId: req.user.id },
    });

    if (!wallet) {
      console.warn("⚠️ No wallet found for user:", req.user.id);
      return res.status(404).json({ message: "Wallet not found" });
    }

    res.json(wallet);
  } catch (error) {
    console.error("💥 Error in getWallet:", error);
    res.status(500).json({ message: "Server error", error: error.message });
  }
};
