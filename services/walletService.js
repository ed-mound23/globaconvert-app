const { PrismaClient } = require("@prisma/client");
const { getExchangeRate } = require("./exchangeService");
const prisma = new PrismaClient();

exports.getWalletByUserId = async (userId) => {
  return await prisma.wallet.findUnique({ where: { userId } });
};

exports.convertCurrency = async (userId, targetCurrency, amount) => {
  if (!targetCurrency || !amount || amount <= 0) {
    throw new Error("Invalid conversion request");
  }

  const wallet = await prisma.wallet.findUnique({ where: { userId } });
  if (!wallet) throw new Error("Wallet not found");
  if (wallet.balance < amount) throw new Error("Insufficient balance");

  const rate = await getExchangeRate(wallet.currency, targetCurrency);
  const converted = amount * rate;

  const updatedWallet = await prisma.wallet.update({
    where: { userId },
    data: {
      balance: wallet.balance - amount + converted,
      currency: targetCurrency,
    },
  });

  return {
    message: `Converted ${amount} ${wallet.currency} to ${converted.toFixed(2)} ${targetCurrency}`,
    newBalance: updatedWallet.balance,
    currency: targetCurrency,
    rateUsed: rate,
  };
};
