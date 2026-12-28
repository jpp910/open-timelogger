import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { querySchema } from "@/core/api";
import { requestSchema } from "@/core/commands";
import type { Backups, BackupStatus } from "./backup";
import { Unusable, type Problem } from "./state-file";
import type { Store } from "./store";

// The PC edition's server. No sign-in: it answers only to this computer, and only to its own page.

export const HOST = "127.0.0.1";
const MAX_BODY = 1_000_000;
const CLOCK_MS = 2 * 60_000;

export type Status = {
  app: "open-timelogger";
  version: string;
  problem: Problem | "unreadable" | null;
  /** The computer's clock is behind the last thing saved: new times would come out wrong. */
  clockBehind: boolean;
  backup: BackupStatus;
};

const HEADERS = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "Cache-Control": "no-store",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

export type Site = Map<string, { type: string; body: Buffer }>;

async function readBody(request: IncomingMessage) {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request as AsyncIterable<Buffer>) {
    size += part.length;
    // Read to the end without keeping it: what is left unread would block the same connection.
    if (size <= MAX_BODY) parts.push(part);
  }
  if (size > MAX_BODY) return null;
  try {
    return JSON.parse(Buffer.concat(parts).toString("utf8")) as Record<string, unknown> | null;
  } catch {
    return null;
  }
}

export function startServer({
  port,
  store,
  backups,
  site,
  version,
}: {
  port: number;
  store: Store;
  backups: Backups;
  site: Site;
  version: string;
}) {
  let closing = false;
  // The latest time seen in the hours: saving with the wrong clock does not make it right.
  let latest = 0;
  const own = () => `${HOST}:${(server.address() as { port: number }).port}`;

  const answer = async (request: IncomingMessage, response: ServerResponse) => {
    const send = (status: number, value: unknown) => {
      response.writeHead(status, { ...HEADERS, "Content-Type": "application/json" });
      response.end(JSON.stringify(value));
    };
    // Another name for this address is another site trying to pass for this one.
    if (request.headers.host !== own()) return send(403, {});
    const url = new URL(request.url ?? "/", `http://${own()}`);

    if (request.method === "GET" && !url.pathname.startsWith("/api/")) {
      const file = site.get(url.pathname === "/" ? "/index.html" : url.pathname);
      if (!file) return send(404, {});
      response.writeHead(200, { ...HEADERS, "Content-Type": file.type });
      return response.end(file.body);
    }

    const from = request.headers["sec-fetch-site"];
    if (from && from !== "same-origin" && from !== "none") return send(403, {});

    if (request.method === "GET" && url.pathname === "/api/status") {
      let problem: Status["problem"] = null;
      let clockBehind = false;
      try {
        const { savedAt } = await store.read();
        latest = Math.max(latest, Date.parse(savedAt));
        clockBehind = Date.now() < latest - CLOCK_MS;
      } catch (error) {
        problem = error instanceof Unusable ? error.problem : "unreadable";
      }
      const status: Status = {
        app: "open-timelogger",
        version,
        problem,
        clockBehind,
        backup: backups.status(),
      };
      return send(200, status);
    }

    if (request.method === "GET" && url.pathname === "/api/data") {
      const query = querySchema.safeParse(Object.fromEntries(url.searchParams));
      if (!query.success) return send(400, { error: "invalidInput" });
      const found = await store.answer(query.data);
      return found ? send(200, found) : send(404, { error: "notFound" });
    }

    if (request.method !== "POST") return send(404, {});
    // Every change says which page it comes from.
    if (request.headers.origin !== `http://${own()}`) return send(403, {});

    // What arrives after being told to stop is refused, and the page says that it was not saved.
    if (closing) return send(503, {});
    if (url.pathname === "/api/command") {
      const body = await readBody(request);
      const command = requestSchema.safeParse(body?.command);
      if (!command.success) return send(400, { ok: false, error: "invalidInput" });
      return send(200, await store.run(command.data, body?.preview === true));
    }
    if (url.pathname === "/api/stop") {
      closing = true;
      await store.settled();
      send(200, {});
      return void stop();
    }
    return send(404, {});
  };

  const server = createServer((request, response) => {
    answer(request, response).catch((error) => {
      // Not saved: it never answers as if it were.
      console.error(new Date().toISOString(), (error as Error).message);
      if (!response.headersSent) response.writeHead(500, HEADERS);
      response.end();
    });
  });

  const stop = () => {
    backups.stop();
    return new Promise<void>((done) => {
      server.close(() => done());
      server.closeIdleConnections();
      setTimeout(() => server.closeAllConnections(), 500).unref();
    });
  };

  return new Promise<{ url: string; stop: typeof stop }>((ready, fail) => {
    server.once("error", fail);
    // Only this computer. A port that is taken also means that the app is already open.
    server.listen(port, HOST, () => ready({ url: `http://${own()}`, stop }));
  });
}
