import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { AppLocale } from "@/i18n/routing";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { audit } from "./audit";

// Accounts exist only by invitation. The link works once and for 7 days; the database keeps only
// its hash. Nothing here reads anyone's hours.

export const INVITE_DAYS = 7;
const DAY = 86_400_000;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const clean = (email: string) => email.trim().toLowerCase();

export async function createInvite(
  db: PrismaClient,
  invite: { email: string; locale: AppLocale; isAdmin?: boolean; invitedBy: string | null },
  now = new Date(),
): Promise<{ ok: true; token: string; id: string } | { ok: false; error: "hasAccount" }> {
  const email = clean(invite.email);
  if (await db.user.findUnique({ where: { email }, select: { id: true } })) {
    return { ok: false, error: "hasAccount" };
  }
  const token = randomBytes(32).toString("base64url");
  return db.$transaction(async (tx) => {
    // A new link cancels the previous ones.
    await tx.invite.deleteMany({ where: { email, acceptedAt: null } });
    const { id } = await tx.invite.create({
      data: {
        email,
        tokenHash: hash(token),
        locale: invite.locale,
        isAdmin: invite.isAdmin ?? false,
        expiresAt: new Date(now.getTime() + INVITE_DAYS * DAY),
      },
    });
    await audit(tx, invite.invitedBy, invite.isAdmin ? "invite.sentAdmin" : "invite.sent", id);
    return { ok: true as const, token, id };
  });
}

const usable = (token: string, now: Date) => ({
  tokenHash: hash(token),
  acceptedAt: null,
  expiresAt: { gt: now },
});

export async function findInvite(db: PrismaClient, token: string, now = new Date()) {
  return db.invite.findFirst({
    where: usable(token, now),
    select: { email: true, locale: true },
  });
}

/** Creates the account and spends the invitation, together. `passwordHash`: from Better Auth. */
export async function acceptInvite(
  db: PrismaClient,
  token: string,
  person: { name: string; passwordHash: string; locale: AppLocale; timeZone: string },
  now = new Date(),
): Promise<{ ok: true; userId: string } | { ok: false }> {
  const userId = randomUUID();
  try {
    await db.$transaction(async (tx) => {
      const { count } = await tx.invite.updateMany({
        where: usable(token, now),
        data: { acceptedAt: now },
      });
      if (count === 0) throw new Error("invite");
      const { email, isAdmin } = await tx.invite.findUniqueOrThrow({
        where: { tokenHash: hash(token) },
      });
      await tx.user.create({
        data: {
          id: userId,
          name: person.name,
          email,
          // The link arrived there.
          emailVerified: true,
          isAdmin,
          locale: person.locale,
          timeZone: person.timeZone,
        },
      });
      await tx.account.create({
        data: {
          id: randomUUID(),
          accountId: userId,
          providerId: "credential",
          userId,
          password: person.passwordHash,
        },
      });
      await audit(tx, userId, "account.created");
    });
    return { ok: true, userId };
  } catch (error) {
    const code = (error as { code?: string }).code;
    if ((error as Error).message === "invite" || code === "P2002") return { ok: false };
    throw error;
  }
}

/** Is there another admin who can sign in? Locks them, so two cannot leave at the same time. */
async function anotherAdmin(tx: Prisma.TransactionClient, userId: string) {
  const admins = await tx.$queryRaw<{ id: string }[]>`
    select "id" from "User" where "isAdmin" and "disabledAt" is null order by "id" for update`;
  return admins.some((a) => a.id !== userId);
}

export async function setDisabled(
  db: PrismaClient,
  adminId: string,
  userId: string,
  disabled: boolean,
): Promise<{ ok: true } | { ok: false; error: "notFound" | "lastAdmin" }> {
  return db.$transaction(async (tx) => {
    const others = await anotherAdmin(tx, userId);
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user) return { ok: false as const, error: "notFound" as const };
    if (disabled && user.isAdmin && !others) {
      return { ok: false as const, error: "lastAdmin" as const };
    }
    await tx.user.update({
      where: { id: userId },
      data: { disabledAt: disabled ? new Date() : null },
    });
    if (disabled) await tx.session.deleteMany({ where: { userId } });
    await audit(tx, adminId, disabled ? "account.disabled" : "account.enabled", userId);
    return { ok: true as const };
  });
}

/** Deletes the account with all its hours. The id stays, to delete it again after a restore. */
export async function deleteAccount(
  db: PrismaClient,
  userId: string,
): Promise<{ ok: true } | { ok: false; error: "lastAdmin" }> {
  return db.$transaction(async (tx) => {
    const others = await anotherAdmin(tx, userId);
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.isAdmin && !others) return { ok: false as const, error: "lastAdmin" as const };
    await tx.deletedAccount.create({ data: { userId } });
    await tx.invite.deleteMany({ where: { email: user.email } });
    await tx.verification.deleteMany({ where: { value: userId } });
    await tx.user.delete({ where: { id: userId } });
    await audit(tx, userId, "account.deleted");
    return { ok: true as const };
  });
}

export async function listAccounts(db: PrismaClient) {
  const [users, invites] = await Promise.all([
    db.user.findMany({
      select: { id: true, name: true, email: true, isAdmin: true, disabledAt: true },
      orderBy: { createdAt: "asc" },
    }),
    db.invite.findMany({
      where: { acceptedAt: null },
      select: { id: true, email: true, expiresAt: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  return { users, invites };
}
