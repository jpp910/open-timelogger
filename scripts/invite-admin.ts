// First account of an installation: `pnpm account:invite-admin person@example.com [pt|en]`. Prints
// a single-use link, valid for 7 days. Needs no email service.
import "dotenv/config";
import { toLocale, routing } from "../i18n/routing";
import { createInvite } from "../server/data/accounts";
import { prisma } from "../server/data/db";

async function main() {
  const [email, language] = process.argv.slice(2);
  if (!email?.includes("@")) throw new Error("Which email? pnpm account:invite-admin <email>");
  const locale = toLocale(language);
  const invite = await createInvite(prisma, { email, locale, isAdmin: true, invitedBy: null });
  if (!invite.ok) throw new Error("That email already has an account.");
  const path = `/${locale}${routing.pathnames["/invite"][locale]}`;
  console.log(`${new URL(path, process.env.BETTER_AUTH_URL)}#${invite.token}`);
}

main()
  .catch((error: Error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
