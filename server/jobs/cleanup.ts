import type { PrismaClient } from "@/generated/prisma/client";

const DAY = 86_400_000;
export const AUDIT_DAYS = 365;

/** Removes what has passed its time: activity after 12 months, sessions, codes and old invites. */
export async function cleanup(db: PrismaClient, now = new Date()) {
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const audit = await db.auditLog.deleteMany({ where: { at: { lt: ago(AUDIT_DAYS) } } });
  await db.session.deleteMany({ where: { expiresAt: { lt: now } } });
  await db.verification.deleteMany({ where: { expiresAt: { lt: now } } });
  await db.invite.deleteMany({ where: { expiresAt: { lt: ago(30) } } });
  const old = { where: { lastRequest: { lt: BigInt(ago(2).getTime()) } } };
  await db.attempt.deleteMany(old);
  await db.rateLimit.deleteMany(old);
  return { auditRemoved: audit.count };
}
