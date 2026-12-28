import { readFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import * as z from "zod";
import { patiently, writeNew } from "./state-file";

// Where everything is. `data` has the hours and the settings, and no update touches it; each
// version of the program has its own folder.

export const places = (root: string) => ({
  root,
  data: path.join(root, "data"),
  code: path.join(root, "code"),
  versions: path.join(root, "versions"),
  config: path.join(root, "data", "config.json"),
  active: path.join(root, "version.json"),
  log: path.join(root, "data", "app.log"),
});

const configSchema = z.object({
  port: z.int().min(1024).max(65_535),
  /** Folder of the copies, somewhere else. `null`: no copies, and the app says so. */
  backups: z.string().min(1).nullable(),
  language: z.enum(["pt", "en"]),
  source: z.object({ url: z.string().min(1), branch: z.string().min(1) }),
});
export type Config = z.infer<typeof configSchema>;

export const readConfig = async (root: string): Promise<Config> =>
  configSchema.parse(JSON.parse(await readFile(places(root).config, "utf8")));

export const readActive = async (root: string): Promise<string> =>
  z
    .object({ active: z.string().regex(/^[\w-]+$/) })
    .parse(JSON.parse(await readFile(places(root).active, "utf8"))).active;

export async function writeActive(root: string, active: string) {
  const file = places(root).active;
  await rm(`${file}.new`, { force: true });
  await writeNew(`${file}.new`, JSON.stringify({ active }));
  await patiently(() => rename(`${file}.new`, file));
}

export const programOf = (root: string, version: string) =>
  path.join(places(root).versions, version, "timelogger.mjs");
