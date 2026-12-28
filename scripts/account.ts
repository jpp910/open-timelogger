// For whoever cannot sign in and asks for their data, or for it to be deleted (docs/HOSTING.md):
//   pnpm --silent account:export person@example.com > file.json
//   pnpm account:delete person@example.com
import "dotenv/config";
import { deleteAccount } from "../server/data/accounts";
import { prisma } from "../server/data/db";
import { exportAccount } from "../server/data/hours";

async function main() {
  const [action, email] = process.argv.slice(2);
  const user = await prisma.user.findUnique({ where: { email: (email ?? "").toLowerCase() } });
  if (!user) throw new Error("No account has that email.");
  if (action === "export") {
    console.log(JSON.stringify(await exportAccount(prisma, user.id), null, 2));
  } else if (action === "delete") {
    const result = await deleteAccount(prisma, user.id);
    if (!result.ok) throw new Error("It is the only active administrator: invite another first.");
    console.error("Account and hours deleted.");
  } else {
    throw new Error("export or delete?");
  }
}

main()
  .catch((error: Error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
