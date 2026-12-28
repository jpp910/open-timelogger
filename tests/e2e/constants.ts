import { tmpdir } from "node:os";
import { join } from "node:path";

/** Password of the made-up accounts in development and in the tests. Works nowhere else. */
export const PASSWORD = "only-for-development-1";

/** Emails of the test app, apart from the development ones. */
export const E2E_OUTBOX = join(tmpdir(), "time-logger-e2e-outbox.jsonl");

/** One account per file and per screen size: the tests run at the same time. */
export const ACCOUNTS = ["auth", "journey", "screens", "account", "admin", "leaving"] as const;
export const SIZES = ["computador", "telemovel"] as const;
export const emailOf = (account: (typeof ACCOUNTS)[number], size: string) =>
  `${account}.${size}@example.test`;
