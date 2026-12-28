import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { countInWindow, type CountDb } from "./window-count";

// Wrong passwords, counted by where they come from AND by email: a stranger who fails on purpose
// only makes themselves wait, never the owner of the account. The first 5 are free; then the wait
// doubles from 1 minute up to 1 hour. An hour without trying resets it. Someone with many addresses
// still faces the emailed code. Counted before checking the password, in one statement, so
// simultaneous requests do not get past it.

const FREE = 5;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** From the same place, with any email. */
const MAX_PER_ORIGIN = 60;

const digest = (text: string) => createHash("sha256").update(text).digest("hex");
const keyOf = (origin: string, email: string) =>
  `login:${digest(`${origin}|${email.trim().toLowerCase()}`)}`;

/**
 * Where the visitor comes from, from the proxy (which overwrites whatever the visitor sends). In
 * IPv6 it is the first half of the address: one home connection has all the others.
 */
export function originOf(headers: Headers | undefined) {
  const ip = headers?.get("x-real-ip")?.trim().toLowerCase();
  if (!ip) return "unknown";
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [start = "", end] = ip.split("::");
  const left = start ? start.split(":") : [];
  const right = end ? end.split(":") : [];
  const zeros = end === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  const groups = [...left, ...Array<string>(zeros).fill("0"), ...right];
  return groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ""))
    .join(":");
}

/** `false`: too soon, the password is not even looked at. */
export async function takeLoginAttempt(
  db: CountDb,
  origin: string,
  email: string,
  now = Date.now(),
): Promise<boolean> {
  const total = await countInWindow(db, `login-origin:${digest(origin)}`, HOUR, now);
  if (total > MAX_PER_ORIGIN) return false;

  const id = randomUUID();
  const at = BigInt(now);
  // "id" changes only when the attempt is accepted: that is how this one knows it was.
  const [row] = await db.$queryRaw<{ id: string }[]>`
    INSERT INTO "Attempt" AS r ("id", "key", "count", "lastRequest")
    VALUES (${id}, ${keyOf(origin, email)}, 1, ${at})
    ON CONFLICT ("key") DO UPDATE SET
      "id" = ${id},
      "count" = CASE WHEN r."lastRequest" <= ${at - BigInt(HOUR)} THEN 1 ELSE r."count" + 1 END,
      "lastRequest" = ${at}
    WHERE r."count" < ${FREE}
      OR ${at} >= r."lastRequest" + LEAST(${HOUR}, ${MINUTE} * POWER(2, LEAST(r."count" - ${FREE}, 10)))
    RETURNING "id"`;
  return row?.id === id;
}

export function clearLoginAttempts(db: CountDb, origin: string, email: string) {
  return db.attempt.deleteMany({ where: { key: keyOf(origin, email) } });
}
