import { describe, expect, it, vi } from "vitest";
import { foundIn, hashParts, isPasswordLeaked, pwnedMode, RANGE_URL } from "./index";

// SHA-1 de "password" = 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8 (known value).
const PASSWORD_SUFFIX = "1E4C9B93F3F0682250B6CF8331B7EE68FD8";

function respondWith(body: string, status = 200) {
  return vi.fn(async () => new Response(body, { status }));
}

describe("leaked passwords", () => {
  it("only the first 5 characters of the hash leave the server", async () => {
    const fetcher = respondWith("");
    await isPasswordLeaked("password", { mode: "real", fetcher });
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${RANGE_URL}5BAA6`);
    // What goes in the request besides the service URL: only "5BAA6".
    expect(url.slice(RANGE_URL.length)).toBe("5BAA6");
    expect(url).not.toContain(PASSWORD_SUFFIX);
    expect((init.headers as Record<string, string>)["Add-Padding"]).toBe("true");
  });

  it("the hash is split into 5 characters that leave and 35 that stay", () => {
    expect(hashParts("password")).toEqual({ prefix: "5BAA6", suffix: PASSWORD_SUFFIX });
  });

  it("leaked when the rest of the hash comes in the answer with a count above 0", async () => {
    const body = `0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n${PASSWORD_SUFFIX}:10434004\r\n`;
    expect(await isPasswordLeaked("password", { mode: "real", fetcher: respondWith(body) })).toBe(
      true,
    );
  });

  it("not leaked when the rest of the hash is not in the answer", async () => {
    const body = "0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n";
    expect(await isPasswordLeaked("password", { mode: "real", fetcher: respondWith(body) })).toBe(
      false,
    );
  });

  it("padding lines (count 0) do not count as leaked", () => {
    expect(foundIn(`${PASSWORD_SUFFIX}:0\r\n`, PASSWORD_SUFFIX)).toBe(false);
  });

  it("if the service fails, the password is accepted and a warning is logged", async () => {
    const warn = vi.fn();
    const down = vi.fn(async () => {
      throw new Error("rede em baixo");
    });
    expect(await isPasswordLeaked("password", { mode: "real", fetcher: down, warn })).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    const error = vi.fn();
    expect(
      await isPasswordLeaked("password", {
        mode: "real",
        fetcher: respondWith("", 503),
        warn: error,
      }),
    ).toBe(false);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("HTTP 503"));
  });

  it("in simulated mode nothing goes to the network", async () => {
    const fetcher = respondWith("");
    expect(await isPasswordLeaked("Password1234!", { mode: "simulated", fetcher })).toBe(true);
    expect(await isPasswordLeaked("OutraQualquer2026", { mode: "simulated", fetcher })).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("in production it asks the service; outside it, simulates; the variable decides", () => {
    expect(pwnedMode({ NODE_ENV: "production" })).toBe("real");
    expect(pwnedMode({ NODE_ENV: "development" })).toBe("simulated");
    expect(pwnedMode({ NODE_ENV: "production", PWNED_PASSWORDS_MODE: "simulated" })).toBe(
      "simulated",
    );
    expect(pwnedMode({ NODE_ENV: "development", PWNED_PASSWORDS_MODE: "real" })).toBe("real");
  });
});
