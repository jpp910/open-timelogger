import "server-only";
import { audit } from "@/server/data/audit";
import { prisma } from "@/server/data/db";
import { auth } from "./better-auth";
import { clearLoginAttempts, takeLoginAttempt } from "./login-attempts";

/** The password again, before the changes that matter most. Same limit as sign-in. */
export async function confirmPassword(
  userId: string,
  password: string,
): Promise<"ok" | "currentPasswordWrong" | "loginLocked"> {
  // Counted for this person alone: nobody else is locked out.
  const origin = `confirm:${userId}`;
  if (!(await takeLoginAttempt(prisma, origin, userId))) return "loginLocked";
  const account = await prisma.account.findFirst({
    where: { userId, providerId: "credential" },
    select: { password: true },
  });
  const { password: hasher } = await auth.$context;
  const right = account?.password
    ? await hasher.verify({ hash: account.password, password })
    : false;
  if (!right) {
    await audit(prisma, userId, "password.confirmFailed");
    return "currentPasswordWrong";
  }
  await clearLoginAttempts(prisma, origin, userId);
  return "ok";
}
