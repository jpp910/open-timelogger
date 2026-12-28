import { readFile, rename } from "node:fs/promises";
import path from "node:path";
import { fromText, patiently, writeNew } from "./state-file";
import { HOURS } from "./store";

/**
 * Puts a copy in the place of the hours, with the app closed. What was there is kept next to it,
 * even if damaged. The copy is checked first: a bad one changes nothing.
 */
export async function restore(copy: string, folder: string, now = new Date()) {
  const text = await readFile(copy, "utf8");
  const { state } = fromText(text);
  const file = path.join(folder, HOURS);
  const old = await readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const kept = old === null ? null : path.join(folder, `hours.before-restore-${stamp}.json`);
  if (kept) await writeNew(kept, old!);
  const fresh = `${file}.restore-${stamp}`;
  await writeNew(fresh, text);
  await patiently(() => rename(fresh, file));
  return { kept, state };
}
