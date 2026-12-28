import "server-only";
import { createHash } from "node:crypto";
import { routing } from "@/i18n/routing";
import { countInWindow, type CountDb } from "./window-count";

// Password recovery email limit: 3 per hour for each address. Counts before looking for the
// account, so it is the same whether or not it exists. The link lasts 1 hour, the same as the
// count: anyone who spent their requests can still use the last one received.

export const RESET_MAX_REQUESTS = 3;
export const RESET_WINDOW_MS = 60 * 60 * 1000;

/** Only a hash of the email: whoever asks may not even have an account. */
const keyOf = (email: string) =>
  `reset-request:${createHash("sha256").update(email.trim().toLowerCase()).digest("hex")}`;

/** Counts a request, before sending the email. `false`: no requests left. */
export async function takeResetRequest(
  db: CountDb,
  email: string,
  now = Date.now(),
): Promise<boolean> {
  return (await countInWindow(db, keyOf(email), RESET_WINDOW_MS, now)) <= RESET_MAX_REQUESTS;
}

const RESET_SCREENS: readonly string[] = routing.locales.map(
  (locale) => `/${locale}${routing.pathnames["/reset-password"][locale]}`,
);

/**
 * The link must open the screen to set the password. Anywhere else (or nowhere) it is useless, and
 * someone could spend another person's requests that way.
 */
export const isResetScreen = (redirectTo: unknown) =>
  typeof redirectTo === "string" && RESET_SCREENS.includes(redirectTo);
