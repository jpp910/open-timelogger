import { createHash } from "node:crypto";
import { open, readFile, rename, rm } from "node:fs/promises";
import type { State } from "@/core/types";

// The hours of the PC edition: one file, readable by anyone, with a code that shows any damage.

const APP = "open-timelogger";
export const FORMAT = 1;

/** Why the file cannot be used. It is never replaced by an empty one. */
export type Problem = "missing" | "damaged" | "newer";
export class Unusable extends Error {
  constructor(readonly problem: Problem) {
    super(`hours file: ${problem}`);
  }
}

const codeOf = (state: State) => createHash("sha256").update(JSON.stringify(state)).digest("hex");

export function toText(state: State, savedAt: string) {
  return JSON.stringify({ app: APP, format: FORMAT, savedAt, code: codeOf(state), state }, null, 1);
}

export function fromText(text: string): { state: State; code: string; savedAt: string } {
  let file: { app?: unknown; format?: unknown; savedAt?: unknown; code?: unknown; state?: State };
  try {
    file = JSON.parse(text);
  } catch {
    throw new Unusable("damaged");
  }
  if (file?.app !== APP || typeof file.format !== "number") throw new Unusable("damaged");
  if (file.format > FORMAT) throw new Unusable("newer");
  if (!file.state || codeOf(file.state) !== file.code) throw new Unusable("damaged");
  return { state: file.state, code: file.code, savedAt: String(file.savedAt) };
}

export async function readState(path: string) {
  let text: string;
  try {
    text = await patiently(() => readFile(path, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new Unusable("missing");
    throw error;
  }
  return { text, ...fromText(text) };
}

/** On Windows, an antivirus may hold a file for a moment. */
export async function patiently<T>(action: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? "";
      if (attempt === 8 || !["EPERM", "EBUSY", "EACCES"].includes(code)) throw error;
      await new Promise((done) => setTimeout(done, 25 * attempt));
    }
  }
}

/** Writes a file that must not exist yet, and only returns when it is on the disk. */
export async function writeNew(path: string, text: string) {
  const file = await open(path, "wx");
  try {
    await file.writeFile(text, "utf8");
    await file.sync();
  } finally {
    await file.close();
  }
}

export const previousOf = (path: string) => path.replace(/\.json$/, ".previous.json");

/**
 * Saves next to the file, on the disk, and only then changes places. Whatever happens in between
 * (no space, no power), the file is whole: with the hours of before or with the new ones.
 */
export async function writeState(path: string, state: State, savedAt: string) {
  const text = toText(state, savedAt);
  const [fresh, previous] = [`${path}.new`, previousOf(path)];
  await patiently(() => rm(fresh, { force: true }));
  await writeNew(fresh, text);
  const before = await patiently(() => readFile(path, "utf8"));
  await patiently(() => rm(`${previous}.new`, { force: true }));
  await writeNew(`${previous}.new`, before);
  await patiently(() => rename(`${previous}.new`, previous));
  await patiently(() => rename(fresh, path));
}
