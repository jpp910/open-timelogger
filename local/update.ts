import { copyFile, cp, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { totals } from "@/core/money";
import { places, readActive, writeActive } from "./config";
import { restore } from "./restore";
import { readState, writeNew } from "./state-file";
import { HOURS, openStore } from "./store";

export type Sum = { projects: number; entries: number; minutes: number; cents: number };

/** What there is in a folder of hours, after using it as the app does. */
export async function sumOf(folder: string): Promise<Sum> {
  const store = openStore(folder);
  await store.answer({ type: "base" });
  const { state } = await store.read();
  const { minutes, cents } = totals(state.entries);
  return { projects: state.projects.length, entries: state.entries.length, minutes, cents };
}

export type Steps = {
  /** Gets the newest version and builds it. Gives its name and the folder with it. */
  build: () => Promise<{ version: string; folder: string }>;
  /** What the new version finds in a folder of hours. */
  check: (version: string, folder: string) => Promise<Sum>;
  start: () => Promise<{ version: string; problem: unknown } | null>;
  stop: () => Promise<void>;
};
export type Outcome = "same" | "updated" | "kept";

/**
 * Changes the version of the program. The new one is built with the old one still working, tried on
 * a copy of the hours, and only then put in place. If anything fails, the version and the hours go
 * back to what they were.
 */
export async function update(root: string, steps: Steps, now = new Date()): Promise<Outcome> {
  const { data, versions } = places(root);
  const old = await readActive(root);
  const { version, folder } = await steps.build();
  if (version === old) {
    await steps.start();
    return "same";
  }
  await mkdir(versions, { recursive: true });
  await rm(path.join(versions, version), { recursive: true, force: true });
  await cp(folder, path.join(versions, version), { recursive: true });

  await steps.stop();
  // From here on nobody writes: this copy has everything.
  const file = path.join(data, HOURS);
  const before = path.join(data, "before-update");
  const copy = path.join(before, `hours-${now.toISOString().replace(/[:.]/g, "-")}.json`);
  const trial = await mkdtemp(path.join(tmpdir(), "timelogger-trial-"));
  let changed = false;
  try {
    const { text } = await readState(file);
    await mkdir(before, { recursive: true });
    await writeNew(copy, text);
    const [mine, its] = [path.join(trial, "old"), path.join(trial, "new")];
    for (const place of [mine, its]) {
      await mkdir(place);
      await copyFile(copy, path.join(place, HOURS));
    }
    const [expected, found] = [await sumOf(mine), await steps.check(version, its)];
    if (JSON.stringify(expected) !== JSON.stringify(found)) {
      throw new Error("the new version does not find the same hours");
    }
    changed = true;
    await writeActive(root, version);
    const status = await steps.start();
    if (status?.version !== version || status.problem) throw new Error("it did not start");
    return "updated";
  } catch (error) {
    console.error((error as Error).message);
    if (changed) {
      await steps.stop();
      await writeActive(root, old);
      // The new version may have written the hours in its own way.
      if ((await readFile(file, "utf8")) !== (await readFile(copy, "utf8"))) {
        await restore(copy, data, now);
      }
    }
    await steps.start();
    return "kept";
  } finally {
    await rm(trial, { recursive: true, force: true });
  }
}
