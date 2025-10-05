// ✅ Direct Prisma import
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

// Mock providers (expand with real APIs later)
const providers = [
  { id: "airtime", name: "Airtime & Data", countries: ["KE", "UG", "TZ", "NG"], fee: 0.01 },
  { id: "kplc", name: "Kenya Power (KPLC)", countries: ["KE"], fee: 0.01 },
  { id: "paybill", name: "Paybill / Till Payments", countries: ["KE"], fee: 0.01 },
  { id: "dstv", name: "DSTV / TV Bills", countries: ["KE", "NG"], fee: 0.01 },
];

// ✅ List available bill providers
exports.getProviders = async (req, res) => {
  try {
    console.log("📡 [GET /billpay/providers] Fetching providers...");
    console.log("👉 Providers to send:", providers);

    res.status(200).json({
      success: true,
      providers,
    });
  } catch (err) {
    console.error("❌ GetProviders Error:", err);
    res.status(500).json({ success: false, message: "Failed to fetch providers" });
  }
};

// ✅ Pay bill handler
exports.payBill = async (req, res) => {
  try {
    const userId = req.user.id;
    const { providerId, account, amount, currency } = req.body;

    console.log("📡 [POST /billpay/pay] Incoming body:", req.body);

    // validation
    if (!providerId || !account || !amount || !currency) {
      console.warn("⚠️ Missing fields:", req.body);
      return res.status(400).json({ success: false, message: "Missing required fields" });
    }

    const provider = providers.find((p) => p.id === providerId);
    if (!provider) {
      console.warn("⚠️ Invalid providerId:", providerId);
      return res.status(400).json({ success: false, message: "Invalid provider" });
    }

    // ✅ fetch wallet
    const wallet = await prisma.wallet.findUnique({ where: { userId } });
    console.log("👛 User wallet:", wallet);

    if (!wallet) {
      return res.status(404).json({ success: false, message: "Wallet not found" });
    }

    const numericAmount = parseFloat(amount);
    if (isNaN(numericAmount) || numericAmount <= 0) {
      console.warn("⚠️ Invalid amount:", amount);
      return res.status(400).json({ success: false, message: "Invalid amount" });
    }

    // ✅ calculate fee
    const fee = numericAmount * provider.fee;
    const totalDebit = numericAmount + fee;

    console.log(`💸 Payment calc: amount=${numericAmount}, fee=${fee}, totalDebit=${totalDebit}`);

    if (wallet.balance < totalDebit) {
      console.warn("⚠️ Insufficient balance. Wallet:", wallet.balance, "Required:", totalDebit);
      return res.status(400).json({ success: false, message: "Insufficient balance" });
    }

    // ✅ deduct from wallet
    const updatedWallet = await prisma.wallet.update({
      where: { userId },
      data: { balance: { decrement: totalDebit } },
    });
    console.log("✅ Wallet updated. New balance:", updatedWallet.balance);

    // ✅ record transaction
    const tx = await prisma.transaction.create({
      data: {
        userId,
        walletId: wallet.id,
        type: "billpay",
        amount: numericAmount,
        currency,
        fee,
        status: "completed",
        description: `Bill Payment: ${provider.name} - ${account}`,
      },
    });

    console.log("📝 Transaction recorded:", tx);

    // ✅ return clean response
    return res.status(201).json({
      success: true,
      message: "Bill payment successful",
      walletBalance: updatedWallet.balance,
      transaction: tx,
    });
  } catch (err) {
    console.error("❌ BillPay Error:", err);
    res.status(500).json({ success: false, message: "Bill payment failed" });
  }
};

// ✅ Fetch bill payment history for logged-in user
exports.getHistory = async (req, res) => {
  try {
    const userId = req.user.id;
    console.log("📡 [GET /billpay/history] Fetching history for user:", userId);

    const transactions = await prisma.transaction.findMany({
      where: { userId, type: "billpay" },
      orderBy: { createdAt: "desc" },
      take: 10,
    });

    console.log("📝 Raw billpay transactions:", transactions);

    const withProviderNames = transactions.map((tx) => {
      const provider = providers.find((p) => tx.description?.includes(p.name));
      return {
        ...tx,
        providerName: provider ? provider.name : "Unknown",
      };
    });

    console.log("✅ History with provider names:", withProviderNames);

    res.status(200).json({
      success: true,
      count: withProviderNames.length,
      data: withProviderNames,
    });
  } catch (err) {
    console.error("❌ BillPay History Error:", err);
    res.status(500).json({ success: false, message: "Failed to fetch billpay history" });
  }
};
