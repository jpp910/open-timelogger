import { access, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fromText, writeNew } from "./state-file";
import type { Store } from "./store";

// Copies of the hours in another place (a NAS). Each one has its own name and none is ever deleted
// or replaced: they are small.

const EVERY_MS = 60 * 60_000;
const RETRY_MS = 60_000;
const WAIT_MS = 60_000;

/**
 * `off`: no folder was chosen. `unreachable`: the folder does not answer. `failed`: it answers, but
 * the copy could not be made.
 */
export type BackupStatus = {
  state: "ok" | "unreachable" | "failed" | "off";
  lastAt: string | null;
};
/** The last good copy, kept with the hours. */
type Last = { code: string; at: string; file: string };
class Unreachable extends Error {}

const LAST = "last-backup.json";
const exists = (file: string) =>
  access(file).then(
    () => true,
    () => false,
  );

/** One copy, read again from where it was left before it counts. */
export async function copyTo(folder: string, text: string, now: Date) {
  const name = `hours-${now.toISOString().replace(/[:.]/g, "-")}.json`;
  const file = path.join(folder, name);
  // The folder is made by the installation: if it is not there, this is not the right place.
  await access(folder).catch((error: Error) => {
    throw new Unreachable(error.message);
  });
  if (await exists(file)) throw new Error("a copy with this name exists");
  const fresh = `${file}.new`;
  try {
    await writeNew(fresh, text);
    if ((await readFile(fresh, "utf8")) !== text) throw new Error("the copy is not equal");
    await rename(fresh, file);
  } catch (error) {
    await rm(fresh, { force: true }).catch(() => undefined);
    throw error;
  }
  return file;
}

const within = <T>(job: Promise<T>, ms: number) => {
  let timer: NodeJS.Timeout;
  const late = new Promise<never>((_done, fail) => {
    timer = setTimeout(() => fail(new Unreachable("no answer")), ms);
  });
  return Promise.race([job, late]).finally(() => clearTimeout(timer));
};

export function startBackups({
  store,
  dataFolder,
  folder,
  now = () => new Date(),
  waitMs = WAIT_MS,
  everyMs = EVERY_MS,
  retryMs = RETRY_MS,
  copy = copyTo,
}: {
  store: Store;
  dataFolder: string;
  folder: string | null;
  now?: () => Date;
  waitMs?: number;
  everyMs?: number;
  retryMs?: number;
  copy?: typeof copyTo;
}) {
  let status: BackupStatus = { state: folder ? "ok" : "off", lastAt: null };
  let copying: Promise<unknown> | null = null;
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;
  const lastFile = path.join(dataFolder, LAST);

  let last: Last | null | undefined;

  const attempt = async () => {
    if (!folder) return;
    last ??= await readFile(lastFile, "utf8").then(JSON.parse, () => null);
    status = { ...status, lastAt: last?.at ?? null };
    try {
      // Damaged hours stop here: they never reach the copies.
      const { text } = await store.read();
      const { code } = fromText(text);
      // One that got stuck still holds the network: it is not joined by another.
      if (copying) throw new Unreachable("the previous copy is stuck");
      const at = now();
      const job = (async () => {
        const there = last?.code === code && path.dirname(last.file) === path.resolve(folder);
        if (there && (await exists(last!.file))) return last!;
        return { code, at: at.toISOString(), file: await copy(path.resolve(folder), text, at) };
      })();
      copying = job.catch(() => undefined).finally(() => (copying = null));
      const done = await within(job, waitMs);
      status = { state: "ok", lastAt: done.at };
      if (done === last) return;
      last = done;
      // The copy is good even if this note about it cannot be saved.
      await writeFile(lastFile, JSON.stringify(done)).catch((error: Error) =>
        console.error("backup note:", error.message),
      );
    } catch (error) {
      console.error("backup:", (error as Error).message);
      status = { ...status, state: error instanceof Unreachable ? "unreachable" : "failed" };
    }
  };

  let running: Promise<void> | null = null;
  const run = () => (running ??= attempt().finally(() => (running = null)));
  const loop = async () => {
    await run();
    if (stopped || !folder) return;
    timer = setTimeout(loop, status.state === "ok" ? everyMs : retryMs);
    timer.unref();
  };
  void loop();

  return {
    status: () => status,
    run,
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
export type Backups = ReturnType<typeof startBackups>;
