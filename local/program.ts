import { spawn } from "node:child_process";
import { openSync, statSync } from "node:fs";
import { programOf, readActive, readConfig, places } from "./config";
import { HOST, type Status } from "./server";

// Finding, starting and stopping the program from outside.

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
export const urlOf = (port: number) => `http://${HOST}:${port}`;

/** `null`: nobody answers. `"other"`: another program has this port. */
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

/** Starts the active version, apart from this one, and waits until it answers. */
export async function startProgram(root: string): Promise<Status | "other" | null> {
  const { port } = await readConfig(root);
  const already = await whoAnswers(port);
  if (already) return already;
  const { log } = places(root);
  const big = (statSync(log, { throwIfNoEntry: false })?.size ?? 0) > 1_000_000;
  const out = openSync(log, big ? "w" : "a");
  const version = await readActive(root);
  spawn(process.execPath, [programOf(root, version), "serve", root], {
    detached: true,
    windowsHide: true,
    stdio: ["ignore", out, out],
    cwd: root,
  }).unref();
  for (let i = 0; i < 80; i++) {
    await wait(250);
    const found = await whoAnswers(port);
    if (found) return found;
  }
  return null;
}

/** Returns when it no longer answers: everything asked for before is saved. */
export async function stopProgram(root: string) {
  const { port } = await readConfig(root);
  const found = await whoAnswers(port);
  if (!found) return;
  if (found === "other") throw new Error("another program has this port");
  await fetch(`${urlOf(port)}/api/stop`, { method: "POST", headers: { Origin: urlOf(port) } });
  for (let i = 0; i < 80; i++) {
    await wait(100);
    if (!(await whoAnswers(port))) return;
  }
  throw new Error("the program did not stop");
}
