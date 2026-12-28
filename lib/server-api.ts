import type { Answers, Api, CommandResult, Query } from "@/core/api";

export class SignedOut extends Error {}

/** The hours, asked to the server (app/api). */
export const serverApi: Api = {
  async query<T extends Query["type"]>(query: Extract<Query, { type: T }>) {
    const params = new URLSearchParams(
      Object.entries(query).filter(([, value]) => value !== undefined) as [string, string][],
    );
    const response = await fetch(`/api/data?${params}`);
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
      });
      if (response.status === 401) return { ok: false, error: "signedOut" };
      if (response.status >= 500) return { ok: false, error: "offline" };
      return (await response.json()) as CommandResult;
    } catch {
      return { ok: false, error: "offline" };
    }
  },
};
