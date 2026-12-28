import { copyFile, cp, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Entry } from "@/core/types";
import { places, readActive, writeActive } from "./config";
import { lockUpdate } from "./lock";
import { restore } from "./restore";
import { readState, Unusable, writeNew } from "./state-file";
import { HOURS, openStore } from "./store";

export type Sum = { projects: number; entries: number; minutes: number; cents: number };

/**
 * Check number of the entries, not what the screen shows: whole minutes, and cents rounded in each
 * entry. An installed version compares its own with the one of the version it is about to use, as
 * text, so this never changes, not even the order of the keys. Otherwise the update is refused.
 */
function checkNumber(entries: Entry[]) {
  let [minutes, cents] = [0, 0];
  for (const e of entries) {
    const ms = Date.parse(e.endedAt) - Date.parse(e.startedAt);
    const mine = Math.max(0, Math.floor(ms / 60_000));
    minutes += mine;
    if (e.billable) cents += Math.floor((mine * e.rateCents * 2 + 60) / 120);
  }
  return { minutes, cents };
}

/** What there is in a folder of hours, after using it as the app does. */
export async function sumOf(folder: string): Promise<Sum> {
  const store = openStore(folder);
  await store.answer({ type: "base" });
  const { state } = await store.read();
  const { minutes, cents } = checkNumber(state.entries);
  return { projects: state.projects.length, entries: state.entries.length, minutes, cents };
}

/**
 * The entries one by one, with seconds and prices, which the check number does not see in full.
 * `null`: written in a way that only a newer version reads.
 */
async function entriesIn(folder: string) {
  try {
    const { state } = await readState(path.join(folder, HOURS));
    return JSON.stringify(
      state.entries
        .map((e) => [
          e.id,
          e.projectId,
          e.day,
          e.startedAt,
          e.endedAt,
          e.timeZone,
          e.billable,
          e.rateCents,
          e.description,
        ])
        .sort((a, b) => (a[0]! < b[0]! ? -1 : 1)),
    );
  } catch (error) {
    if (error instanceof Unusable && error.problem === "newer") return null;
    throw error;
  }
}

export type Steps = {
  /** Gets the newest version and builds it. Gives its name and the folder with it. */
  build: () => Promise<{ version: string; folder: string }>;
  /** What the new version finds in a folder of hours, after opening and saving in it. */
  check: (version: string, folder: string) => Promise<Sum>;
  start: () => Promise<{ version: string; problem: unknown } | null>;
  /** Ends it for sure, or fails. */
  stop: () => Promise<void>;
};

/**
 * `kept`: the earlier version is working again. `stopped`: it could not be put back to work.
 * `copy`: the hours from before, if there was time to copy them. `different`: the hours in use are
 * not equal to them. `aside`: hours that the earlier version cannot read, kept in this file.
 */
export type Outcome =
  | { end: "same" | "updated" }
  | { end: "kept" | "stopped"; copy: string | null; different: boolean; aside: string | null };

/** Puts `version` in use, with the app closed. Gives false if it does not work. */
async function putInUse(root: string, version: string, steps: Steps) {
  await writeActive(root, version);
  const status = await steps.start();
  return status?.version === version && !status.problem;
}

/**
 * Changes the version of the program. The new one is built with the old one still working, tried on
 * a copy of the hours, and only then put in place. If anything fails, the earlier version comes
 * back. Hours that it can read are never taken away, even if they are newer than the copy.
 */
export async function update(root: string, steps: Steps, now = new Date()): Promise<Outcome> {
  const { data, versions } = places(root);
  const lock = await lockUpdate(root);
  let trial: string | null = null;
  try {
    const old = await readActive(root);
    const { version, folder } = await steps.build();
    if (version === old) {
      await steps.start();
      return { end: "same" };
    }
    await rm(path.join(versions, version), { recursive: true, force: true });
    await cp(folder, path.join(versions, version), { recursive: true });

    const file = path.join(data, HOURS);
    const stamp = now.toISOString().replace(/[:.]/g, "-");
    const copy = path.join(data, "before-update", `hours-${stamp}.json`);
    await lock.switching();
    try {
      await steps.stop();
      // From here on nobody writes: this copy has everything.
      const { text } = await readState(file);
      await mkdir(path.dirname(copy), { recursive: true });
      await writeNew(copy, text);
      trial = await mkdtemp(path.join(tmpdir(), "timelogger-trial-"));
      const [mine, its] = [path.join(trial, "old"), path.join(trial, "new")];
      for (const place of [mine, its]) {
        await mkdir(place);
        await copyFile(copy, path.join(place, HOURS));
      }
      const [expected, found] = [await sumOf(mine), await steps.check(version, its)];
      if (JSON.stringify(expected) !== JSON.stringify(found)) {
        throw new Error("the new version does not find the same hours");
      }
      const kept = await entriesIn(its);
      if (kept !== null && kept !== (await entriesIn(mine))) {
        throw new Error("the new version changes the entries");
      }
      if (!(await putInUse(root, version, steps))) throw new Error("it did not start well");
      return { end: "updated" };
    } catch (error) {
      console.error((error as Error).message);
      return await goBack(root, old, copy, steps, now);
    }
  } finally {
    if (trial) await rm(trial, { recursive: true, force: true }).catch(() => undefined);
    await lock.release().catch(() => undefined);
  }
}

async function goBack(
  root: string,
  old: string,
  copy: string,
  steps: Steps,
  now: Date,
): Promise<Outcome> {
  const { data } = places(root);
  let aside: string | null = null;
  const before = await readFile(copy, "utf8").catch(() => null);
  const outcome = async (end: "kept" | "stopped"): Promise<Outcome> => {
    const hours = await readFile(path.join(data, HOURS), "utf8").catch(() => null);
    const different = before !== null && hours !== before;
    return { end, copy: before === null ? null : copy, different, aside };
  };
  try {
    // First of all: whatever fails next, the shortcut opens the earlier version.
    await writeActive(root, old);
    await steps.stop();
    try {
      await readState(path.join(data, HOURS));
    } catch (error) {
      // Written in a way that only the new version knows.
      if (!(error instanceof Unusable) || error.problem !== "newer") throw error;
      aside = (await restore(copy, data, now)).kept;
    }
    if (await putInUse(root, old, steps)) return await outcome("kept");
  } catch (error) {
    console.error((error as Error).message);
  }
  return outcome("stopped");
}

/** Goes to a version that is already here, such as the one before an update. */
export async function changeVersion(root: string, version: string, steps: Omit<Steps, "build">) {
  const lock = await lockUpdate(root);
  try {
    await lock.switching();
    await steps.stop();
    await writeActive(root, version);
    return await steps.start();
  } finally {
    await lock.release();
  }
}
