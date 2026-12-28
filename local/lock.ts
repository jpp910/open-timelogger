import { readFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import { patiently, writeNew } from "./state-file";
import { places } from "./config";

// One update at a time, and nobody opens the app in the moment when the version changes.

/** `switching`: the program is stopped, and only the update may start it. */
type Lock = { pid: number; at: number; switching: boolean };

const TOO_OLD_MS = 60 * 60_000;
export const PASS = "TIMELOGGER_UPDATE_PID";
const fileOf = (root: string) => path.join(places(root).data, "update.lock");

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
};

/** `null` also when the update that left it is no longer running. */
async function readLock(root: string): Promise<Lock | null> {
  const text = await patiently(() => readFile(fileOf(root), "utf8")).catch(() => null);
  if (text === null) return null;
  try {
    const lock = JSON.parse(text) as Lock;
    return alive(lock.pid) && Date.now() - lock.at < TOO_OLD_MS ? lock : null;
  } catch {
    return null;
  }
}

/** The program was started by someone other than the update that is changing it. */
export async function mustWait(root: string) {
  const lock = await readLock(root);
  return lock !== null && lock.switching && String(lock.pid) !== process.env[PASS];
}

export async function lockUpdate(root: string) {
  const file = fileOf(root);
  if (await readLock(root)) throw new Error("another update is running");
  await rm(file, { force: true });
  const text = (switching: boolean) =>
    JSON.stringify({ pid: process.pid, at: Date.now(), switching } satisfies Lock);
  await writeNew(file, text(false));
  return {
    switching: async () => {
      await rm(`${file}.new`, { force: true });
      await writeNew(`${file}.new`, text(true));
      await patiently(() => rename(`${file}.new`, file));
    },
    release: () => patiently(() => rm(file, { force: true })),
  };
}
