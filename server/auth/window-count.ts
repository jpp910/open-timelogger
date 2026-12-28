import "server-only";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";

// Shared counter for the limits per person or per email (code, password, recovery), in the
// Attempt table so it holds across several instances of the app.

export type CountDb = Pick<PrismaClient, "$queryRaw" | "attempt">;

/**
 * Adds one and returns the count, in a single statement: simultaneous requests cannot overtake
 * each other. `lastRequest` stores the start of the window, so insisting during the lock does not
 * extend it.
 */
export async function countInWindow(
  db: CountDb,
  key: string,
  windowMs: number,
  now: number,
): Promise<number> {
  const start = BigInt(now);
  const expired = BigInt(now - windowMs);
  const [row] = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "Attempt" ("id", "key", "count", "lastRequest")
    VALUES (${randomUUID()}, ${key}, 1, ${start})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "Attempt"."lastRequest" <= ${expired}
        THEN 1 ELSE "Attempt"."count" + 1 END,
      "lastRequest" = CASE WHEN "Attempt"."lastRequest" <= ${expired}
        THEN ${start} ELSE "Attempt"."lastRequest" END
    RETURNING "count"`;
  return row!.count;
}
