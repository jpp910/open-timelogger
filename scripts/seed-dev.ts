// Made-up data for development: `pnpm db:seed`. Two accounts, dev@example.test and
// other@example.test, with the password of tests/accounts.ts (it works nowhere else). It deletes
// everything there is: only for a database on this computer.
import "dotenv/config";
import { sampleState } from "../core/sample";
import { prisma } from "../server/data/db";
import { writeState } from "../server/data/import";
import { createAccount } from "../tests/accounts";

async function main() {
  const host = new URL(process.env.DATABASE_URL!).hostname;
  if (host !== "localhost" && host !== "127.0.0.1") {
    throw new Error("pnpm db:seed only writes to a database on this computer.");
  }
  await prisma.user.deleteMany();
  const dev = await createAccount(prisma, "dev@example.test", { isAdmin: true });
  await createAccount(prisma, "other@example.test");
  await writeState(prisma, dev, sampleState(new Date().toISOString(), "Europe/Lisbon"));
  console.log("Accounts: dev@example.test (administrator, with sample hours), other@example.test.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
