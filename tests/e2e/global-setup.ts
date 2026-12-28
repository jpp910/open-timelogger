import { rmSync } from "node:fs";
import { E2E_OUTBOX } from "./constants";

// The database is prepared before the app starts (playwright.config.ts): this runs after.
export default function globalSetup() {
  rmSync(E2E_OUTBOX, { force: true });
}
