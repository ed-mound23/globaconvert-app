// scripts/fixCurrencyCodes.js
require("dotenv").config(); // ✅ Load .env variables

const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  const oldCurrency = "KENYA"; // 🔁 Change this to the wrong currency code
  const newCurrency = "KES";   // ✅ Correct ISO currency code

  // 📝 Update transactions
  const txUpdate = await prisma.transaction.updateMany({
    where: { currency: oldCurrency },
    data: { currency: newCurrency },
  });

  // 📝 Update wallets
  const walletUpdate = await prisma.wallet.updateMany({
    where: { currency: oldCurrency },
    data: { currency: newCurrency },
  });

  console.log(`✅ Transactions updated: ${txUpdate.count}`);
  console.log(`✅ Wallets updated: ${walletUpdate.count}`);
}

main()
  .catch((e) => {
    console.error("❌ Error fixing currency codes:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
