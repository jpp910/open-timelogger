import { spawnSync } from "node:child_process";
import { cp, mkdir, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { places, writeActive, type Config } from "./config";
import { writeNew } from "./state-file";
import { createHours } from "./store";

function run(command: string, args: string[], cwd: string) {
  // pnpm is a .cmd on Windows, and needs a shell. Nothing here comes from outside.
  const done = spawnSync(command, args, {
    cwd,
    stdio: "inherit",
    shell: command === "pnpm",
    // Only the version with a database uses it, but the packages ask for it to install.
    env: { ...process.env, DATABASE_URL: "postgresql://no-database", CI: "true" },
  });
  if (done.status !== 0) throw new Error(`${command} ${args[0]} failed`);
}

const text = (command: string, args: string[], cwd: string) =>
  spawnSync(command, args, { cwd, encoding: "utf8" }).stdout.trim();

/** Gets the newest code of the branch in `config` and builds it, with the locked packages. */
export async function build(root: string, { source }: Pick<Config, "source">) {
  const { code } = places(root);
  if (!(await stat(path.join(code, ".git")).catch(() => null))) {
    await rm(code, { recursive: true, force: true });
    run("git", ["clone", "--branch", source.branch, "--single-branch", source.url, code], root);
  }
  run("git", ["fetch", "origin", source.branch], code);
  run("git", ["checkout", "--quiet", "--force", "--detach", "FETCH_HEAD"], code);
  run("pnpm", ["install", "--frozen-lockfile"], code);
  run("pnpm", ["local:build"], code);
  return {
    version: text("git", ["rev-parse", "--short=10", "HEAD"], code),
    folder: path.join(code, "local", "dist"),
  };
}

/** A new installation, with no hours. Refuses a folder that already has something. */
export async function install(root: string, config: Config, timeZone: string) {
  const { data, versions } = places(root);
  await mkdir(root, { recursive: true });
  if ((await readdir(root)).length > 0) throw new Error(`${root} is not empty`);
  // Hours never live inside a repository: they could be published.
  if (text("git", ["rev-parse", "--is-inside-work-tree"], root) === "true") {
    throw new Error(`${root} is inside a git repository`);
  }
  if (config.backups) await mkdir(config.backups, { recursive: true });
  const { version, folder } = await build(root, config);
  await mkdir(versions);
  await cp(folder, path.join(versions, version), { recursive: true });
  await cp(path.join(folder, "launch.mjs"), path.join(root, "launch.mjs"));
  await cp(path.join(folder, "site", "icon.ico"), path.join(root, "icon.ico"));
  await writeActive(root, version);
  await mkdir(data);
  await writeNew(places(root).config, JSON.stringify(config, null, 2));
  await createHours(data, timeZone);
}

const quoted = (value: string) => `'${value.replaceAll("'", "''")}'`;

/** Windows shortcuts: opening shows no window; updating shows how it is going. */
export function shortcuts(root: string, names: { open: string; update: string }) {
  const launch = path.join(root, "launch.mjs");
  const make = (name: string, target: string, args: string) =>
    `$s = $w.CreateShortcut((Join-Path $d ${quoted(`${name}.lnk`)})); $s.TargetPath = ${quoted(target)}; $s.Arguments = ${quoted(args)}; $s.WorkingDirectory = ${quoted(root)}; $s.IconLocation = ${quoted(path.join(root, "icon.ico"))}; $s.Save()`;
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$w = New-Object -ComObject WScript.Shell",
    "$d = [Environment]::GetFolderPath('Desktop')",
    make(
      names.open,
      path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "conhost.exe"),
      `--headless "${process.execPath}" "${launch}" open`,
    ),
    make(names.update, process.execPath, `"${launch}" update`),
  ].join("; ");
  run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], root);
}
