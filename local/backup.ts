import { access, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fromText, writeNew } from "./state-file";
import type { Store } from "./store";

// Copies of the hours in another place (a NAS). Each one has its own name and none is ever deleted
// or replaced: they are small.

const EVERY_MS = 60 * 60_000;
const RETRY_MS = 60_000;
const WAIT_MS = 60_000;

/** `off`: no folder was chosen. `failed`: there are changes that are not in any copy. */
export type BackupStatus = { state: "ok" | "failed" | "off"; lastAt: string | null };
/** The last good copy, kept with the hours. */
type Last = { code: string; at: string; file: string };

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
  await access(folder);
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
    timer = setTimeout(() => fail(new Error("no answer")), ms);
  });
  return Promise.race([job, late]).finally(() => clearTimeout(timer));
};

export function startBackups({
  store,
  dataFolder,
  folder,
  now = () => new Date(),
  waitMs = WAIT_MS,
}: {
  store: Store;
  dataFolder: string;
  folder: string | null;
  now?: () => Date;
  waitMs?: number;
}) {
  let status: BackupStatus = { state: folder ? "ok" : "off", lastAt: null };
  let copying: Promise<unknown> | null = null;
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;
  const lastFile = path.join(dataFolder, LAST);

  const attempt = async () => {
    if (!folder) return;
    const last: Last | null = await readFile(lastFile, "utf8").then(JSON.parse, () => null);
    status = { ...status, lastAt: last?.at ?? null };
    try {
      // Damaged hours stop here: they never reach the copies.
      const { text } = await store.read();
      const { code } = fromText(text);
      if (last?.code !== code) {
        // One that got stuck still holds the network: it is not joined by another.
        if (copying) throw new Error("the previous copy is stuck");
        const at = now();
        const job = copyTo(folder, text, at);
        copying = job.catch(() => undefined).finally(() => (copying = null));
        const file = await within(job, waitMs);
        const done: Last = { code, at: at.toISOString(), file };
        await writeFile(lastFile, JSON.stringify(done));
        status = { state: "ok", lastAt: done.at };
      } else status = { state: "ok", lastAt: last.at };
    } catch (error) {
      console.error("backup:", (error as Error).message);
      status = { ...status, state: "failed" };
    }
  };

  let running: Promise<void> | null = null;
  const run = () => (running ??= attempt().finally(() => (running = null)));
  const loop = async () => {
    await run();
    if (stopped || !folder) return;
    timer = setTimeout(loop, status.state === "failed" ? RETRY_MS : EVERY_MS);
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
