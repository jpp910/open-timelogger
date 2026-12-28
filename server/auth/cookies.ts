/**
 * "cookie" header for a second call in the same request, after a first one answered with
 * Set-Cookie (e.g. sign-in → send the code). New cookies REPLACE those the browser already had
 * with the same name, and those deleted by the response go away. Appending instead of replacing
 * let another person's old 2FA cookie through.
 */
export function mergeCookies(requestCookie: string | null, setCookies: readonly string[]): string {
  const jar = new Map<string, string>();
  for (const part of (requestCookie ?? "").split(";")) {
    const pair = part.trim();
    const eq = pair.indexOf("=");
    if (eq > 0) jar.set(pair.slice(0, eq), pair.slice(eq + 1));
  }

  for (const header of setCookies) {
    const [pair = "", ...attributes] = header.split(";");
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    const removed = attributes.some((attribute) => {
      const [key = "", raw = ""] = attribute.trim().split("=");
      if (key.toLowerCase() === "max-age") return Number(raw) <= 0;
      if (key.toLowerCase() === "expires") return Date.parse(raw) <= Date.now();
      return false;
    });
    if (removed || value === "") jar.delete(name);
    else jar.set(name, value);
  }

  return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
}
