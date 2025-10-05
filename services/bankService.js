const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();


exports.deposit = async (userId, amount, currency, details) => {
  // TODO: Replace with real Bank API integration
  const wallet = await prisma.wallet.update({
    where: { userId },
    data: { balance: { increment: amount } },
  });

  const tx = await prisma.transaction.create({
    data: {
      userId,
      type: "deposit",
      amount,
      currency,
      status: "completed",
      description: "Bank deposit (mock)",
    },
  });

  return { wallet, tx };
};

exports.withdraw = async (userId, amount, currency, details) => {
  const wallet = await prisma.wallet.findUnique({ where: { userId } });
  if (!wallet || wallet.balance < amount) {
    throw new Error("Insufficient balance");
  }

  const updatedWallet = await prisma.wallet.update({
    where: { userId },
    data: { balance: { decrement: amount } },
  });

  const tx = await prisma.transaction.create({
    data: {
      userId,
      type: "withdraw",
      amount,
      currency,
      status: "pending",
      description: "Bank withdrawal (mock)",
    },
  });

  return { wallet: updatedWallet, tx };
};
