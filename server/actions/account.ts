"use server";

import { getPathname, redirect } from "@/i18n/navigation";
import { toLocale, type AppLocale } from "@/i18n/routing";
import { inviteSchema } from "@/lib/schemas/people";
import { getCtx, type Ctx } from "@/server/auth/session";
import { confirmPassword } from "@/server/auth/step-up";
import { createInvite, deleteAccount, INVITE_DAYS, setDisabled } from "@/server/data/accounts";
import { audit } from "@/server/data/audit";
import { prisma } from "@/server/data/db";
import { exportAccount } from "@/server/data/hours";
import { sendEmail } from "@/server/email/send";
import { inviteEmail } from "@/server/email/templates";

type Failed<E extends string> = { ok: false; error: E | "generic" };
const failed = { ok: false, error: "generic" } as const;

export async function saveLocaleAction(locale: AppLocale): Promise<void> {
  const ctx = await getCtx();
  if (!ctx) return;
  await prisma.user.update({ where: { id: ctx.userId }, data: { locale: toLocale(locale) } });
}

type PasswordError = "currentPasswordWrong" | "loginLocked";

/** Everything the app keeps about the person, as a JSON file. */
export async function exportAccountAction(
  password: string,
): Promise<{ ok: true; text: string } | Failed<PasswordError>> {
  const ctx = await getCtx();
  if (!ctx || typeof password !== "string") return failed;
  const confirmed = await confirmPassword(ctx.userId, password);
  if (confirmed !== "ok") return { ok: false, error: confirmed };
  return { ok: true, text: JSON.stringify(await exportAccount(prisma, ctx.userId), null, 2) };
}

export async function deleteAccountAction(
  locale: AppLocale,
  password: string,
): Promise<Failed<PasswordError | "lastAdmin">> {
  const ctx = await getCtx();
  if (!ctx || typeof password !== "string") return failed;
  const confirmed = await confirmPassword(ctx.userId, password);
  if (confirmed !== "ok") return { ok: false, error: confirmed };
  const result = await deleteAccount(prisma, ctx.userId);
  if (!result.ok) return result;
  return redirect({ href: "/sign-in", locale: toLocale(locale) }) as never;
}

// ─── Admin: accounts, never hours ────────────────────────────────────────────

async function admin(): Promise<Ctx | null> {
  const ctx = await getCtx();
  return ctx?.isAdmin ? ctx : null;
}

export async function inviteAction(
  input: unknown,
): Promise<{ ok: true } | Failed<"emailInvalid" | "hasAccount" | "emailFailed">> {
  const ctx = await admin();
  if (!ctx) return failed;
  const parsed = inviteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "emailInvalid" };
  const { email, isAdmin } = parsed.data;
  const invite = await createInvite(prisma, {
    email,
    isAdmin,
    locale: ctx.locale,
    invitedBy: ctx.userId,
  });
  if (!invite.ok) return invite;
  // After "#": the browser does not send that part, so the link stays out of the server's logs.
  const path = getPathname({ href: "/invite", locale: ctx.locale });
  const url = `${new URL(path, process.env.BETTER_AUTH_URL)}#${invite.token}`;
  try {
    await sendEmail(inviteEmail(email, ctx.locale, url, INVITE_DAYS));
  } catch (error) {
    console.error("[email] invitation failed", error);
    await prisma.invite.deleteMany({ where: { id: invite.id } });
    return { ok: false, error: "emailFailed" };
  }
  return { ok: true };
}

export async function cancelInviteAction(id: string): Promise<{ ok: boolean }> {
  const ctx = await admin();
  if (!ctx || typeof id !== "string") return failed;
  await prisma.invite.deleteMany({ where: { id, acceptedAt: null } });
  await audit(prisma, ctx.userId, "invite.cancelled", id);
  return { ok: true };
}

export async function setDisabledAction(
  userId: string,
  disabled: boolean,
): Promise<{ ok: true } | Failed<"notFound" | "lastAdmin">> {
  const ctx = await admin();
  if (!ctx || typeof userId !== "string" || typeof disabled !== "boolean") return failed;
  return setDisabled(prisma, ctx.userId, userId, disabled);
}
