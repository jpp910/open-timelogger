import { createHash } from "node:crypto";

// Leaked password check (Have I Been Pwned, "Pwned Passwords"), with k-anonymity: only the first 5
// characters of the SHA-1 hash leave the server; the answer carries every hash with that start, and
// the comparison happens here. The password never leaves, nor does the whole hash. Needs no key.
// Mode (PWNED_PASSWORDS_MODE): "real" asks the service (default in production); "simulated" uses no
// network and only the SIMULATED_LEAKED passwords count as leaked (default outside production; the
// end-to-end tests use it). If the service does not answer in 3 s, the password is accepted and a
// warning is logged: a service failure must not stop anyone from signing in.

export const RANGE_URL = "https://api.pwnedpasswords.com/range/";
const TIMEOUT_MS = 3000;

/** Passwords the simulated mode treats as leaked (tests only). */
export const SIMULATED_LEAKED = new Set(["Password1234!", "Qwertyuiop123"]);

export function pwnedMode(env: Record<string, string | undefined> = process.env) {
  if (env.PWNED_PASSWORDS_MODE === "simulated") return "simulated" as const;
  if (env.PWNED_PASSWORDS_MODE === "real") return "real" as const;
  return env.NODE_ENV === "production" ? ("real" as const) : ("simulated" as const);
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/**
 * The two pieces of the SHA-1 hash (upper case): the one that leaves (5) and the one that stays
 * (35).
 */
export function hashParts(password: string): { prefix: string; suffix: string } {
  const hash = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  return { prefix: hash.slice(0, 5), suffix: hash.slice(5) };
}

/** The service's answer has one "SUFFIX:count" line per hash; padding comes with 0. */
export function foundIn(body: string, suffix: string): boolean {
  for (const line of body.split("\n")) {
    const [candidate, count] = line.trim().split(":");
    if (candidate === suffix && Number(count) > 0) return true;
  }
  return false;
}

/** Has the password appeared in data breaches? */
export async function isPasswordLeaked(
  password: string,
  {
    mode = pwnedMode(),
    fetcher = fetch as Fetch,
    warn = console.warn,
  }: { mode?: "real" | "simulated"; fetcher?: Fetch; warn?: (message: string) => void } = {},
): Promise<boolean> {
  if (mode === "simulated") return SIMULATED_LEAKED.has(password);
  const { prefix, suffix } = hashParts(password);
  try {
    const response = await fetcher(RANGE_URL + prefix, {
      // Padding: every answer has a similar size, so the prefix cannot be guessed.
      headers: { "Add-Padding": "true", "User-Agent": "password-check" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return foundIn(await response.text(), suffix);
  } catch (error) {
    warn(
      `[pwned] check unavailable, password accepted: ${error instanceof Error ? error.message : "error"}`,
    );
    return false;
  }
}
