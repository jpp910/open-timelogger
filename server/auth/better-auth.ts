import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, getAuthoritativeSessionFromCtx } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";
import * as z from "zod";
import { toLocale } from "@/i18n/routing";
import { PASSWORD_MIN_LENGTH } from "@/lib/schemas/auth";
import { audit } from "@/server/data/audit";
import { prisma } from "@/server/data/db";
import { sendEmail } from "@/server/email/send";
import { codeEmail, resetEmail } from "@/server/email/templates";
import { isPasswordLeaked } from "@/server/integrations/pwned";
import { afterResponse } from "./after-response";
import { clearCodeLimits, isCodeLocked, takeCodeAttempt, takeCodeSend } from "./code-attempts";
import { AUTH_ERRORS } from "./errors";
import { clearLoginAttempts, originOf, takeLoginAttempt } from "./login-attempts";
import { COOKIE_PREFIX } from "./names";
import { isResetScreen, takeResetRequest } from "./reset-requests";

// Sign-in: email and password, a 6-digit code by email (10 min), trust this device for 30 days,
// recovery by a 1-hour link. The app calls it from its server actions; from outside, only the
// recovery link is open (app/api/auth).

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

type HookCtx = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

/**
 * Whose code it is: the person in the session and the one in the pending sign-in (signed cookie,
 * created only after the right password). Both are counted, so nobody spends the attempts of an
 * account of their own instead of the other person's.
 */
async function codeOwners(ctx: HookCtx): Promise<string[]> {
  const session = await getAuthoritativeSessionFromCtx(ctx);
  const cookie = ctx.context.createAuthCookie("two_factor");
  const challenge = await ctx.getSignedCookie(cookie.name, ctx.context.secret);
  const pending = challenge
    ? await ctx.context.internalAdapter.findVerificationValue(challenge)
    : null;
  const owners = [session?.user.id, pending?.value].filter((id): id is string => Boolean(id));
  // If it cannot tell whose it is, it refuses instead of leaving sign-in without a limit.
  if (owners.length === 0) {
    throw new APIError("UNAUTHORIZED", { code: "INVALID_TWO_FACTOR_COOKIE" });
  }
  return [...new Set(owners)];
}

/** The email in the request, or `null` if it is not one (Better Auth refuses it next). */
function emailIn(ctx: HookCtx): string | null {
  const email = (ctx.body as { email?: unknown } | undefined)?.email;
  return z.email().max(254).safeParse(email).data ?? null;
}

async function limitCode(ctx: HookCtx) {
  const sending = ctx.path === "/two-factor/send-otp";
  for (const userId of await codeOwners(ctx)) {
    // With no attempts left it does not send either: that code could no longer be used.
    const locked = sending
      ? await isCodeLocked(prisma, userId)
      : !(await takeCodeAttempt(prisma, userId));
    if (locked) throw new APIError("TOO_MANY_REQUESTS", { code: AUTH_ERRORS.loginLocked });
    if (sending && !(await takeCodeSend(prisma, userId))) throw new APIError("TOO_MANY_REQUESTS");
  }
}

export const auth = betterAuth({
  appName: "time logger",
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  // The emailed code is mandatory: nobody turns it off, not even with the password.
  disabledPaths: ["/update-user", "/change-email", "/two-factor/disable", "/delete-user"],

  user: {
    additionalFields: { locale: { type: "string", defaultValue: "pt", input: false } },
  },

  emailAndPassword: {
    enabled: true,
    // Accounts come only from an invitation (server/data/accounts.ts).
    disableSignUp: true,
    minPasswordLength: PASSWORD_MIN_LENGTH,
    resetPasswordTokenExpiresIn: 60 * MINUTE,
    revokeSessionsOnPasswordReset: true,
    // Sent after the response: waiting for it would tell that the account exists.
    sendResetPassword: ({ user, url }) =>
      afterResponse(async () => {
        try {
          const locale = toLocale((user as { locale?: string }).locale);
          await sendEmail(resetEmail(user.email, locale, url));
        } catch (error) {
          console.error("[email] password recovery failed", error);
        }
      }),
    onPasswordReset: async ({ user }) => {
      await audit(prisma, user.id, "password.reset");
      // They proved the email is theirs: clears the code locks, cancels sign-ins started with the
      // old password and forgets the trusted devices.
      await clearCodeLimits(prisma, user.id);
      await prisma.verification.deleteMany({ where: { value: user.id } });
    },
  },

  advanced: {
    cookiePrefix: COOKIE_PREFIX,
    ipAddress: { ipAddressHeaders: ["x-real-ip"] },
  },

  // Ends after 7 days without use.
  session: { expiresIn: 7 * DAY, updateAge: DAY },

  rateLimit: { enabled: true, storage: "database", window: 60, max: 100 },

  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const user = await prisma.user.findUnique({ where: { id: session.userId } });
          if (!user) throw new APIError("UNAUTHORIZED");
          if (user.disabledAt) {
            throw new APIError("FORBIDDEN", { code: AUTH_ERRORS.accountDisabled });
          }
        },
      },
    },
  },

  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/reset-password" || ctx.path === "/change-password") {
        const next = (ctx.body as { newPassword?: unknown } | undefined)?.newPassword;
        if (typeof next === "string" && (await isPasswordLeaked(next))) {
          throw new APIError("BAD_REQUEST", { code: AUTH_ERRORS.passwordLeaked });
        }
        return;
      }
      if (ctx.path === "/two-factor/verify-otp" || ctx.path === "/two-factor/send-otp") {
        return limitCode(ctx);
      }
      const email = emailIn(ctx);
      if (!email) return;
      if (ctx.path === "/request-password-reset") {
        if (!isResetScreen((ctx.body as { redirectTo?: unknown }).redirectTo)) {
          throw new APIError("BAD_REQUEST");
        }
        if (!(await takeResetRequest(prisma, email))) {
          throw new APIError("TOO_MANY_REQUESTS", { code: AUTH_ERRORS.resetLimit });
        }
      }
      if (
        ctx.path === "/sign-in/email" &&
        !(await takeLoginAttempt(prisma, originOf(ctx.headers), email))
      ) {
        throw new APIError("TOO_MANY_REQUESTS", { code: AUTH_ERRORS.loginLocked });
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      const returned = ctx.context.returned;
      const userId = (returned as { user?: { id?: string } } | undefined)?.user?.id;
      const accepted = !(returned instanceof APIError) && Boolean(userId);
      if (ctx.path === "/two-factor/verify-otp" && accepted) {
        await clearCodeLimits(prisma, userId!);
      }
      const email = ctx.path === "/sign-in/email" ? emailIn(ctx) : null;
      if (email && accepted) await clearLoginAttempts(prisma, originOf(ctx.headers), email);
    }),
  },

  plugins: [
    twoFactor({
      issuer: "time logger",
      totpOptions: { disable: true },
      otpOptions: {
        period: 10,
        digits: 6,
        allowedAttempts: 5,
        storeOTP: "hashed",
        sendOTP: async ({ user, otp }) => {
          const locale = toLocale((user as { locale?: string }).locale);
          await sendEmail(codeEmail(user.email, locale, otp));
        },
      },
      trustDeviceMaxAge: 30 * DAY,
      twoFactorCookieMaxAge: 10 * MINUTE,
    }),
    // Must be last: writes the cookies when sign-in runs in a server action.
    nextCookies(),
  ],
});
