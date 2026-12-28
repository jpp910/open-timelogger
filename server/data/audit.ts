import "server-only";
import type { Prisma } from "@/generated/prisma/client";

/** Activity kept for a year (server/jobs/cleanup.ts). Never passwords, hours or descriptions. */
export type AuditAction =
  | "signIn"
  | "signIn.failed"
  | "signOut"
  | "code.failed"
  | "password.changed"
  | "password.confirmFailed"
  | "password.resetRequested"
  | "password.reset"
  | "period.exported"
  | "period.invoice"
  | "period.reopen"
  | "account.created"
  | "account.exported"
  | "account.deleted"
  | "account.disabled"
  | "account.enabled"
  | "invite.sent"
  | "invite.sentAdmin"
  | "invite.cancelled";

export async function audit(
  db: Pick<Prisma.TransactionClient, "auditLog">,
  userId: string | null,
  action: AuditAction,
  target?: string,
) {
  await db.auditLog.create({ data: { userId, action, target: target ?? null } });
}
