import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { PASSWORD } from "./e2e/constants";

/** A made-up account, ready to sign in. Returns its id. */
export async function createAccount(db: PrismaClient, email: string, { isAdmin = false } = {}) {
  const id = randomUUID();
  const name = email.split("@")[0]!;
  await db.user.create({ data: { id, name, email, isAdmin, emailVerified: true } });
  await db.account.create({
    data: {
      id: randomUUID(),
      accountId: id,
      providerId: "credential",
      userId: id,
      password: await hashPassword(PASSWORD),
    },
  });
  return id;
}
