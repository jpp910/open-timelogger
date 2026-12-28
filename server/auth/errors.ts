import { APIError } from "better-auth/api";

/** Our own error codes. */
export const AUTH_ERRORS = {
  loginLocked: "LOGIN_LOCKED",
  accountDisabled: "ACCOUNT_DISABLED",
  passwordLeaked: "PASSWORD_LEAKED",
  resetLimit: "RESET_LIMIT",
} as const;

/** Errors the sign-in screens know how to show (Auth.errors.*). */
export type AuthErrorKey =
  | "invalidCredentials"
  | "loginLocked"
  | "accountDisabled"
  | "tooManyRequests"
  | "invalidCode"
  | "codeExpired"
  | "invalidLink"
  | "currentPasswordWrong"
  | "passwordLeaked"
  | "resetLimit"
  | "generic";

const KEYS: Record<string, AuthErrorKey> = {
  INVALID_EMAIL_OR_PASSWORD: "invalidCredentials",
  [AUTH_ERRORS.loginLocked]: "loginLocked",
  [AUTH_ERRORS.accountDisabled]: "accountDisabled",
  [AUTH_ERRORS.passwordLeaked]: "passwordLeaked",
  [AUTH_ERRORS.resetLimit]: "resetLimit",
  INVALID_CODE: "invalidCode",
  OTP_HAS_EXPIRED: "codeExpired",
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "codeExpired",
  INVALID_TWO_FACTOR_COOKIE: "codeExpired",
  INVALID_TOKEN: "invalidLink",
  INVALID_PASSWORD: "currentPasswordWrong",
  ACCOUNT_TEMPORARILY_LOCKED: "tooManyRequests",
};

export function authErrorKey(error: unknown): AuthErrorKey {
  if (!(error instanceof APIError)) return "generic";
  const code = (error.body as { code?: string } | undefined)?.code ?? "";
  return KEYS[code] ?? (error.statusCode === 429 ? "tooManyRequests" : "generic");
}
