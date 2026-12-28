import { spawn, spawnSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import en from "@/messages/en.json";
import pt from "@/messages/pt.json";
import { startBackups } from "./backup";
import { places, programOf, readActive, readConfig, type Config } from "./config";
import { build, install, shortcuts } from "./install";
import { startProgram, stopProgram, urlOf, whoAnswers } from "./program";
import { restore } from "./restore";
import { startServer, type Site } from "./server";
import { openStore } from "./store";
import { sumOf, update, type Sum } from "./update";

// The program of the PC edition (docs/LOCAL.md).

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

/** The whole site in memory: no address can reach any other file. */
function readSite(folder: string): Site {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true });
  return new Map(
    files
      .filter((f) => f.isFile())
      .map((f) => {
        const file = path.join(f.parentPath, f.name);
        const type = TYPES[path.extname(f.name)] ?? "application/octet-stream";
        const address = `/${path.relative(folder, file).replaceAll("\\", "/")}`;
        return [address, { type, body: readFileSync(file) }];
      }),
  );
}

async function serve(root: string) {
  const config = await readConfig(root);
  const { data } = places(root);
  const store = openStore(data);
  const backups = startBackups({ store, dataFolder: data, folder: config.backups });
  const site = readSite(path.join(import.meta.dirname, "site"));
  const version = path.basename(import.meta.dirname);
  await startServer({ port: config.port, store, backups, site, version });
}

const show = (url: string) =>
  // The tests have no browser to open.
  process.env.TIMELOGGER_PRINT_ADDRESS
    ? console.log(url)
    : process.platform === "win32"
      ? spawnSync("rundll32.exe", ["url.dll,FileProtocolHandler", url])
      : spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();

const textsOf = async (root: string) => {
  const language = await readConfig(root).then(
    (c) => c.language,
    () => "pt" as const,
  );
  return (language === "pt" ? pt : en).Local;
};

async function open(root: string) {
  let why = "";
  try {
    const { port } = await readConfig(root);
    const found = await startProgram(root);
    if (found && found !== "other") return void show(urlOf(port));
    why = found === "other" ? `port ${port}` : places(root).log;
  } catch (error) {
    why = (error as Error).message;
  }
  // No window to write to: a page says it.
  const t = await textsOf(root);
  const page = path.join(tmpdir(), "timelogger-problem.html");
  const safe = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  writeFileSync(
    page,
    `<!doctype html><meta charset="utf-8"><title>timelogger</title><body style="font:16px/1.5 system-ui;max-width:36em;margin:4em auto;padding:0 1em"><h1>${safe(t.notOpenedTitle)}</h1><p>${safe(t.notOpened)}</p><p><code>${safe(why)}</code></p>`,
  );
  show(pathToFileURL(page).href);
}

async function runUpdate(root: string) {
  const t = await textsOf(root);
  console.log(`${t.updating}\n`);
  let outcome: keyof typeof ENDS = "failed";
  const ENDS = {
    same: t.updateSame,
    updated: t.updated,
    kept: t.updateKept,
    failed: t.updateFailed,
  };
  try {
    const config = await readConfig(root);
    outcome = await update(root, {
      build: () => build(root, config),
      check: async (version, folder) => {
        const program = programOf(root, version);
        const done = spawnSync(process.execPath, [program, "check", folder], { encoding: "utf8" });
        if (done.status !== 0) throw new Error(done.stderr);
        return JSON.parse(done.stdout) as Sum;
      },
      start: async () => {
        const found = await startProgram(root);
        return found === "other" ? null : found;
      },
      stop: () => stopProgram(root),
    });
  } catch (error) {
    console.error((error as Error).message);
  }
  console.log(`\n${ENDS[outcome]}`);
  if (!process.stdin.isTTY) return;
  const line = createInterface({ input: process.stdin, output: process.stdout });
  await line.question(`\n${t.pressEnter}`);
  line.close();
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      backups: { type: "string" },
      port: { type: "string", default: "4620" },
      language: { type: "string", default: "pt" },
      "time-zone": { type: "string", default: Intl.DateTimeFormat().resolvedOptions().timeZone },
      source: { type: "string", default: "https://github.com/jpp910/open-timelogger.git" },
      branch: { type: "string", default: "main" },
      "no-shortcuts": { type: "boolean", default: false },
    },
  });
  const [command, folder, copy] = positionals;
  if (!command || !folder) throw new Error("which command, and in which folder? docs/LOCAL.md");
  const root = path.resolve(folder);
  if (command === "serve") return serve(root);
  if (command === "open") return open(root);
  if (command === "update") return runUpdate(root);
  if (command === "stop") return stopProgram(root);
  if (command === "check") return void console.log(JSON.stringify(await sumOf(root)));
  if (command === "restore" && copy) {
    if (await whoAnswers((await readConfig(root)).port)) throw new Error("close the app first");
    const { kept } = await restore(path.resolve(copy), places(root).data);
    return void console.log(await sumOf(places(root).data), { kept });
  }
  if (command === "install") {
    const config: Config = {
      port: Number(values.port),
      backups: values.backups ?? null,
      language: values.language === "en" ? "en" : "pt",
      source: { url: values.source, branch: values.branch },
    };
    await install(root, config, values["time-zone"]);
    const t = await textsOf(root);
    if (!values["no-shortcuts"])
      shortcuts(root, { open: t.shortcutOpen, update: t.shortcutUpdate });
    return void console.log(`installed ${await readActive(root)} in ${root}`);
  }
  throw new Error(`unknown command: ${command}`);
}

main().catch((error) => {
  console.error((error as Error).message);
  process.exitCode = 1;
});
