import "server-only";
import { after } from "next/server";

/**
 * Runs after the response has gone out, so the time it takes says nothing to whoever asked.
 * Outside a Next request (tests, jobs) it runs right away, and the caller waits.
 */
export async function afterResponse(task: () => Promise<void>): Promise<void> {
  try {
    after(task);
  } catch {
    await task();
  }
}
