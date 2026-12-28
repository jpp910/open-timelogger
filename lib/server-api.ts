import type { Answers, Api, CommandResult, Query } from "@/core/api";

export class SignedOut extends Error {}

/** After this, the screen says it could not confirm, instead of waiting without end. */
const WAIT_MS = 20_000;

/** The hours, asked to the server (app/api). */
export const serverApi: Api = {
  async query<T extends Query["type"]>(query: Extract<Query, { type: T }>) {
    const params = new URLSearchParams(
      Object.entries(query).filter(([, value]) => value !== undefined) as [string, string][],
    );
    const response = await fetch(`/api/data?${params}`, {
      signal: AbortSignal.timeout(WAIT_MS),
    });
    if (response.status === 401) throw new SignedOut();
    if (!response.ok) throw new Error(`data: ${response.status}`);
    return (await response.json()) as Answers[T];
  },
  async run(command, preview = false) {
    try {
      const response = await fetch("/api/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command, preview }),
        signal: AbortSignal.timeout(WAIT_MS),
      });
      if (response.status === 401) return { ok: false, error: "signedOut" };
      if (response.status >= 500) return { ok: false, error: "offline" };
      return (await response.json()) as CommandResult;
    } catch {
      return { ok: false, error: "offline" };
    }
  },
};
