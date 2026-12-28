import { execFile } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { test as base } from "@playwright/test";
import { createHours } from "../store";

const run = promisify(execFile);
const DIST = path.resolve(__dirname, "../dist");

const freePort = () =>
  new Promise<number>((done) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => done(port));
    });
  });

/** An installation in a new folder, as local/install.ts leaves it. */
async function installed() {
  const root = mkdtempSync(path.join(tmpdir(), "timelogger-e2e-"));
  const [data, nas] = [path.join(root, "data"), path.join(root, "nas")];
  for (const folder of [data, nas]) mkdirSync(folder);
  cpSync(DIST, path.join(root, "versions", "v1"), { recursive: true });
  cpSync(path.join(DIST, "launch.mjs"), path.join(root, "launch.mjs"));
  writeFileSync(path.join(root, "version.json"), '{"active":"v1"}');
  const port = await freePort();
  const source = { url: "https://example.test/x.git", branch: "main" };
  const config = { port, backups: nas, language: "pt", source };
  writeFileSync(path.join(data, "config.json"), JSON.stringify(config));
  await createHours(data, "Europe/Lisbon");
  /** What the shortcut does; gives the address that it would open. */
  const launch = async (command: string) => {
    const env = { ...process.env, TIMELOGGER_PRINT_ADDRESS: "1" };
    const done = await run(process.execPath, [path.join(root, "launch.mjs"), command], { env });
    return done.stdout.trim();
  };
  return { root, data, nas, port, launch, url: `http://127.0.0.1:${port}` };
}

export const test = base.extend<{ app: Awaited<ReturnType<typeof installed>> }>({
  app: async ({}, provide) => {
    const app = await installed();
    await provide(app);
    await app.launch("stop");
  },
});
