const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const wallets = await prisma.wallet.findMany({
    select: { id: true, balance: true }
  });
  console.log(wallets);
}

main().finally(() => prisma.$disconnect());
