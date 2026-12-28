"use server";

import { cookies, headers } from "next/headers";
import { getPathname, redirect } from "@/i18n/navigation";
import { toLocale, type AppLocale } from "@/i18n/routing";
import { maskEmail } from "@/lib/format/email";
import {
  changePasswordSchema,
  newPasswordSchema,
  requestResetSchema,
  signInSchema,
  verifyCodeSchema,
} from "@/lib/schemas/auth";
import { acceptInviteSchema } from "@/lib/schemas/people";
import { confirmPassword } from "@/server/auth/step-up";
import { afterResponse } from "@/server/auth/after-response";
import { auth } from "@/server/auth/better-auth";
import { mergeCookies } from "@/server/auth/cookies";
import { authErrorKey, type AuthErrorKey } from "@/server/auth/errors";
import { CODE_HINT_COOKIE } from "@/server/auth/names";
import { getCtx } from "@/server/auth/session";
import { acceptInvite, findInvite } from "@/server/data/accounts";
import { audit } from "@/server/data/audit";
import { prisma } from "@/server/data/db";
import { isPasswordLeaked } from "@/server/integrations/pwned";

export type AuthActionResult = {
  ok: false;
  error:
    | AuthErrorKey
    | "invalidInput"
    | "passwordTooShort"
    | "passwordsDontMatch"
    | "nameRequired"
    | "inviteInvalid";
};
export type FormResult = { ok: true } | AuthActionResult;

const passwordError = (issues: { message: string }[]) => {
  const known = ["passwordTooShort", "passwordsDontMatch", "nameRequired"] as const;
  return known.find((k) => issues.some((i) => i.message === k)) ?? "invalidInput";
};

/** Signed in: into the app, in the person's own language. */
async function enter(userId: string): Promise<never> {
  await audit(prisma, userId, "signIn");
  (await cookies()).delete(CODE_HINT_COOKIE);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  return redirect({ href: "/hours", locale: toLocale(user.locale) }) as never;
}

export async function signInAction(locale: AppLocale, input: unknown): Promise<AuthActionResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalidInput" };
  const requestHeaders = await headers();
  let userId: string | null = null;
  try {
    const { headers: responseHeaders, response } = await auth.api.signInEmail({
      body: parsed.data,
      headers: requestHeaders,
      returnHeaders: true,
    });
    if ("twoFactorRedirect" in response && response.twoFactorRedirect) {
      const next = new Headers(requestHeaders);
      next.set(
        "cookie",
        mergeCookies(requestHeaders.get("cookie"), responseHeaders.getSetCookie()),
      );
      await auth.api.sendTwoFactorOTP({ body: {}, headers: next });
      (await cookies()).set(CODE_HINT_COOKIE, maskEmail(parsed.data.email), {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 10 * 60,
      });
    } else {
      userId = (response as { user: { id: string } }).user.id;
    }
  } catch (error) {
    const key = authErrorKey(error);
    if (key === "generic") console.error("[auth] sign-in failed", error);
    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email.toLowerCase() },
      select: { id: true },
    });
    // Not when it was stopped by the limit: a stranger would fill the log.
    if (!STOPPED.includes(key)) await audit(prisma, user?.id ?? null, "signIn.failed");
    return { ok: false, error: key };
  }
  // Outside the try: Next's redirect works by throwing.
  if (userId) return enter(userId);
  return redirect({ href: "/code", locale }) as never;
}

const STOPPED: string[] = ["loginLocked", "tooManyRequests"];

/** Whose password was right and still owes the code. The cookie carries a random id, not the person. */
async function whoIsSigningIn(): Promise<string | null> {
  const cookie = (await cookies()).getAll().find((c) => c.name.endsWith(".two_factor"));
  const id = cookie?.value.slice(0, cookie.value.lastIndexOf("."));
  if (!id) return null;
  const { internalAdapter } = await auth.$context;
  return (await internalAdapter.findVerificationValue(id))?.value ?? null;
}

export async function verifyCodeAction(
  _locale: AppLocale,
  input: unknown,
): Promise<AuthActionResult> {
  const parsed = verifyCodeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalidInput" };
  let userId: string;
  // Read before: too many wrong codes erase it.
  const waiting = await whoIsSigningIn();
  try {
    const result = await auth.api.verifyTwoFactorOTP({
      body: parsed.data,
      headers: await headers(),
    });
    userId = result.user.id;
  } catch (error) {
    const key = authErrorKey(error);
    if (waiting && !STOPPED.includes(key)) await audit(prisma, waiting, "code.failed");
    return { ok: false, error: key };
  }
  return enter(userId);
}

export async function resendCodeAction(): Promise<FormResult> {
  try {
    await auth.api.sendTwoFactorOTP({ body: {}, headers: await headers() });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: authErrorKey(error) };
  }
}

/** The answer is the same whether or not the account exists. */
export async function requestPasswordResetAction(
  locale: AppLocale,
  input: unknown,
): Promise<FormResult> {
  const parsed = requestResetSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalidInput" };
  try {
    await auth.api.requestPasswordReset({
      body: {
        email: parsed.data.email,
        redirectTo: getPathname({ href: "/reset-password", locale }),
      },
      headers: await headers(),
    });
    // After the response, like the email: waiting for it would tell that the account exists.
    await afterResponse(async () => {
      const user = await prisma.user.findUnique({
        where: { email: parsed.data.email.toLowerCase() },
        select: { id: true },
      });
      if (user) await audit(prisma, user.id, "password.resetRequested");
    });
  } catch (error) {
    const key = authErrorKey(error);
    if (key === "resetLimit" || key === "tooManyRequests") return { ok: false, error: key };
  }
  return { ok: true };
}

export async function resetPasswordAction(
  token: string,
  _locale: AppLocale,
  input: unknown,
): Promise<FormResult> {
  const parsed = newPasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: passwordError(parsed.error.issues) };
  try {
    await auth.api.resetPassword({
      body: { newPassword: parsed.data.password, token },
      headers: await headers(),
    });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: authErrorKey(error) };
  }
}

/** Whose invitation it is, or `null` if it is no longer valid. */
export async function checkInviteAction(token: string): Promise<string | null> {
  if (typeof token !== "string" || token.length > 100) return null;
  return (await findInvite(prisma, token))?.email ?? null;
}

/** Creates the account from an invitation. The person then signs in like any other time. */
export async function acceptInviteAction(locale: AppLocale, input: unknown): Promise<FormResult> {
  const parsed = acceptInviteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: passwordError(parsed.error.issues) };
  const { token, name, password, timeZone } = parsed.data;
  if (!(await findInvite(prisma, token))) return { ok: false, error: "inviteInvalid" };
  if (await isPasswordLeaked(password)) return { ok: false, error: "passwordLeaked" };
  const { password: hasher } = await auth.$context;
  const passwordHash = await hasher.hash(password);
  const result = await acceptInvite(prisma, token, {
    name,
    passwordHash,
    locale: toLocale(locale),
    timeZone,
  });
  return result.ok ? { ok: true } : { ok: false, error: "inviteInvalid" };
}

export async function changePasswordAction(input: unknown): Promise<FormResult> {
  const ctx = await getCtx();
  if (!ctx) return { ok: false, error: "generic" };
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: passwordError(parsed.error.issues) };
  const confirmed = await confirmPassword(ctx.userId, parsed.data.current);
  if (confirmed !== "ok") return { ok: false, error: confirmed };
  try {
    const requestHeaders = await headers();
    await auth.api.changePassword({
      body: { currentPassword: parsed.data.current, newPassword: parsed.data.password },
      headers: requestHeaders,
    });
    // The other devices have to sign in again.
    await auth.api.revokeOtherSessions({ headers: requestHeaders });
    await prisma.verification.deleteMany({
      where: { value: ctx.userId, identifier: { startsWith: "trust-device-" } },
    });
  } catch (error) {
    return { ok: false, error: authErrorKey(error) };
  }
  await audit(prisma, ctx.userId, "password.changed");
  return { ok: true };
}

export async function signOutAction(locale: AppLocale) {
  const ctx = await getCtx();
  await auth.api.signOut({ headers: await headers() }).catch(() => null);
  if (ctx) await audit(prisma, ctx.userId, "signOut");
  redirect({ href: "/sign-in", locale: toLocale(locale) });
}
