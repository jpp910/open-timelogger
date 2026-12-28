import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { closeSync, openSync, statSync } from "node:fs";
import { programOf, readActive, readConfig, places } from "./config";
import { PASS } from "./lock";
import { HOST, type Status } from "./server";
import type { Steps, Sum } from "./update";

// Finding, starting and stopping the program from outside.

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
export const urlOf = (port: number) => `http://${HOST}:${port}`;

/** `null`: nobody answers. `"other"`: something else has this port, or it does not make sense. */
export async function whoAnswers(port: number): Promise<Status | "other" | null> {
  try {
    const response = await fetch(`${urlOf(port)}/api/status`, {
      signal: AbortSignal.timeout(5_000),
    });
    const status = (await response.json()) as Status;
    return status?.app === "open-timelogger" ? status : "other";
  } catch (error) {
    const cause = (error as { cause?: { code?: string } }).cause;
    return cause?.code === "ECONNREFUSED" ? null : "other";
  }
}

const ended = (child: ChildProcess) => child.exitCode !== null || child.signalCode !== null;

/** Ends a program that this process started. Saving is safe at any moment: see state-file.ts. */
async function end(child: ChildProcess) {
  if (ended(child)) return;
  child.kill("SIGKILL");
  for (let i = 0; i < 50 && !ended(child); i++) await wait(100);
  if (!ended(child)) throw new Error("the program does not end");
}

export type Started = { found: Status | "other" | null; child: ChildProcess | null };

/** Starts the active version, apart from this one, and waits until it answers. */
export async function startProgram(root: string, waitMs = 20_000): Promise<Started> {
  const { port } = await readConfig(root);
  const already = await whoAnswers(port);
  if (already) return { found: already, child: null };
  const { log } = places(root);
  const big = (statSync(log, { throwIfNoEntry: false })?.size ?? 0) > 1_000_000;
  const out = openSync(log, big ? "w" : "a");
  const version = await readActive(root);
  const child = spawn(process.execPath, [programOf(root, version), "serve", root], {
    detached: true,
    windowsHide: true,
    stdio: ["ignore", out, out],
    cwd: root,
    env: { ...process.env, [PASS]: String(process.pid) },
  });
  child.on("error", () => undefined);
  child.unref();
  closeSync(out);
  const until = Date.now() + waitMs;
  while (Date.now() < until) {
    await wait(250);
    const found = await whoAnswers(port);
    if (found && found !== "other") return { found, child };
    // It ended by itself. Another one may have been faster to open.
    if (ended(child)) return { found: await whoAnswers(port), child };
  }
  // Late or stuck: it is not left behind to open when nobody expects it.
  await end(child);
  return { found: await whoAnswers(port), child };
}

/** Returns when it no longer answers: everything asked for before is saved. */
export async function stopProgram(root: string) {
  const { port } = await readConfig(root);
  const found = await whoAnswers(port);
  if (!found) return;
  if (found === "other") throw new Error("another program has this port");
  const signal = AbortSignal.timeout(10_000);
  await fetch(`${urlOf(port)}/api/stop`, {
    method: "POST",
    headers: { Origin: urlOf(port) },
    signal,
  });
  for (let i = 0; i < 80; i++) {
    await wait(100);
    if (!(await whoAnswers(port))) return;
  }
  throw new Error("the program did not stop");
}

/** The steps of an update, with the real programs. */
export function stepsOf(root: string, build: Steps["build"], waitMs?: number): Steps {
  let mine: ChildProcess | null = null;
  return {
    build,
    check: async (version, folder) => {
      const done = spawnSync(process.execPath, [programOf(root, version), "check", folder], {
        encoding: "utf8",
        timeout: 60_000,
      });
      if (done.status !== 0) throw new Error(done.stderr || "the new version does not run");
      return JSON.parse(done.stdout) as Sum;
    },
    start: async () => {
      const { found, child } = await startProgram(root, waitMs);
      mine = child;
      return found === "other" ? null : found;
    },
    stop: async () => {
      try {
        await stopProgram(root);
      } catch (error) {
        // Only one that this update started may be ended by force.
        if (!mine) throw error;
        await end(mine);
      }
      mine = null;
    },
  };
}
