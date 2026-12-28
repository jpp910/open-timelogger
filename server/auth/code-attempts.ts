import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { countInWindow, type CountDb } from "./window-count";

// Per-person limit of the 6-digit code: 5 attempts in 15 minutes and 4 sends (1 + 3 resends) in 10
// minutes. Requesting another code or signing in again does not reset the count; only the right
// code or a new password by email does. Stored in the Attempt table so it holds across several
// instances of the app.

export const CODE_MAX_ATTEMPTS = 5;
export const CODE_ATTEMPTS_WINDOW_MS = 15 * 60 * 1000;
export const CODE_MAX_SENDS = 4;
export const CODE_SENDS_WINDOW_MS = 10 * 60 * 1000;

const attemptKey = (userId: string) => `code-attempt:${userId}`;
const sendKey = (userId: string) => `code-send:${userId}`;

/** Counts an attempt, before checking the code. `false`: no attempts left. */
export async function takeCodeAttempt(
  db: CountDb,
  userId: string,
  now = Date.now(),
): Promise<boolean> {
  return (
    (await countInWindow(db, attemptKey(userId), CODE_ATTEMPTS_WINDOW_MS, now)) <= CODE_MAX_ATTEMPTS
  );
}

/** Are the attempts spent? Read-only: does not count. */
export async function isCodeLocked(
  db: CountDb,
  userId: string,
  now = Date.now(),
): Promise<boolean> {
  const row = await db.attempt.findUnique({ where: { key: attemptKey(userId) } });
  if (!row) return false;
  return row.count >= CODE_MAX_ATTEMPTS && now - Number(row.lastRequest) < CODE_ATTEMPTS_WINDOW_MS;
}

/** Counts a send, before sending the code. `false`: no sends left. */
export async function takeCodeSend(
  db: CountDb,
  userId: string,
  now = Date.now(),
): Promise<boolean> {
  return (await countInWindow(db, sendKey(userId), CODE_SENDS_WINDOW_MS, now)) <= CODE_MAX_SENDS;
}

/** Resets both of the person's counts. */
export function clearCodeLimits(db: Pick<PrismaClient, "attempt">, userId: string) {
  return db.attempt.deleteMany({ where: { key: { in: [attemptKey(userId), sendKey(userId)] } } });
}
