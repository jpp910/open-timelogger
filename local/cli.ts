import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { addTotals } from "@/core/money";
import { projectSummary } from "@/core/views";
import en from "@/messages/en.json";
import pt from "@/messages/pt.json";
import { startBackups } from "./backup";
import { places, programOf, readActive, readConfig, type Config } from "./config";
import { build, install, shortcuts } from "./install";
import { mustWait } from "./lock";
import { startProgram, stepsOf, stopProgram, urlOf, whoAnswers } from "./program";
import { restore } from "./restore";
import { startServer, type Site } from "./server";
import { openStore } from "./store";
import { changeVersion, sumOf, update } from "./update";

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
  const server = await startServer({ port: config.port, store, backups, site, version });
  // Asked after having the port: an update that did not see this program is seen here.
  if (await mustWait(root)) await server.stop();
}

/**
 * What an update asks of the new version, with a copy of the hours: that its page opens, that it
 * finds the same hours and that it saves.
 */
async function check(folder: string) {
  const store = openStore(folder);
  const backups = startBackups({ store, dataFolder: folder, folder: null });
  const site = readSite(path.join(import.meta.dirname, "site"));
  const server = await startServer({ port: 0, store, backups, site, version: "check" });
  try {
    const get = async (address: string) => {
      const response = await fetch(new URL(address, server.url));
      if (!response.ok) throw new Error(`${address}: ${response.status}`);
      return response.text();
    };
    const page = await get("/");
    for (const [, address] of page.matchAll(/(?:src|href)="([^"]+)"/g)) await get(address!);
    const found = await sumOf(folder);
    const id = randomUUID();
    const today = new Date().toISOString().slice(0, 10);
    const period = { start: today, end: today, rateCents: 100, plannedMinutes: null };
    const values = { code: id.slice(0, 8), name: "Check", color: "navy", notes: "" };
    const command = {
      type: "project.create",
      id,
      ...values,
      billable: true,
      autoPeriods: false,
      period,
    };
    const saved = await fetch(`${server.url}/api/command`, {
      method: "POST",
      headers: { Origin: server.url, "Content-Type": "application/json" },
      body: JSON.stringify({ command }),
    });
    if (!((await saved.json()) as { ok?: boolean }).ok) throw new Error("it does not save");
    if ((await sumOf(folder)).projects !== found.projects + 1) throw new Error("it did not save");
    return found;
  } finally {
    // Also when it fails: open, it would keep the update waiting.
    await server.stop();
  }
}

/** The totals of a folder of hours, as the app shows them: each project is the sum of its periods. */
async function totalsIn(folder: string) {
  const { projects, periods, entries } = (await openStore(folder).read()).state;
  const { minutes, cents } = addTotals(
    projects.map((p) => projectSummary(p.id, periods, entries).total),
  );
  return { projects: projects.length, entries: entries.length, minutes, cents };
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
  let waiting = false;
  try {
    const { port } = await readConfig(root);
    waiting = await mustWait(root);
    const { found } = waiting ? { found: null } : await startProgram(root);
    if (found && found !== "other") return void show(urlOf(port));
    why = found === "other" ? `port ${port}` : places(root).log;
  } catch (error) {
    why = (error as Error).message;
  }
  // No window to write to: a page says it.
  const t = await textsOf(root);
  const page = path.join(tmpdir(), "timelogger-problem.html");
  const safe = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const reason = waiting
    ? `<p>${safe(t.updatingNow)}</p>`
    : `<p>${safe(t.notOpened)}</p><p><code>${safe(why)}</code></p>`;
  writeFileSync(
    page,
    `<!doctype html><meta charset="utf-8"><title>timelogger</title><body style="font:16px/1.5 system-ui;max-width:36em;margin:4em auto;padding:0 1em"><h1>${safe(t.notOpenedTitle)}</h1>${reason}`,
  );
  show(pathToFileURL(page).href);
}

async function runUpdate(root: string) {
  const t = await textsOf(root);
  console.log(`${t.updating}\n`);
  let message = t.updateFailed;
  try {
    const config = await readConfig(root);
    const outcome = await update(
      root,
      stepsOf(root, () => build(root, config)),
    );
    message = {
      same: t.updateSame,
      updated: t.updated,
      kept: t.updateKept,
      stopped: t.updateStopped,
    }[outcome.end];
    if (outcome.end === "kept" || outcome.end === "stopped") {
      const { copy, different, aside } = outcome;
      if (different) message += `\n${t.updateDifferent}`;
      if (copy) message += `\n${t.updateCopy.replace("{file}", copy)}`;
      if (aside) message += `\n${t.updateAside.replace("{file}", aside)}`;
    }
  } catch (error) {
    console.error((error as Error).message);
  }
  console.log(`\n${message}`);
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
      source: { type: "string", default: "https://github.com/jpp-works/open-timelogger.git" },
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
  if (command === "check") return void console.log(JSON.stringify(await check(root)));
  if (command === "sum") return void console.log(await totalsIn(places(root).data));
  if (command === "use" && copy) {
    if (!existsSync(programOf(root, copy))) throw new Error(`there is no version ${copy}`);
    const steps = stepsOf(root, () => Promise.reject(new Error("nothing to build")));
    return void console.log(await changeVersion(root, copy, steps));
  }
  if (command === "restore" && copy) {
    if (await whoAnswers((await readConfig(root)).port)) throw new Error("close the app first");
    const { kept } = await restore(path.resolve(copy), places(root).data);
    return void console.log(await totalsIn(places(root).data), { kept });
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
    const copies = config.backups ? path.resolve(config.backups) : "none";
    const version = await readActive(root);
    return void console.log(`installed ${version} in ${root}\ncopies: ${copies}`);
  }
  throw new Error(`unknown command: ${command}`);
}

main().catch((error) => {
  console.error((error as Error).message);
  process.exitCode = 1;
});
