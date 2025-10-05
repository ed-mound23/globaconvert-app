// scripts/getUserById.js
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  const id = "0ac6dbcf-12ce-4971-9cac-b740db42adcc"; // paste the userId you provided
  const user = await prisma.user.findUnique({ where: { id } });
  console.log(user); // shows { id, email, name, ... }
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
