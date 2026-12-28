// Restores a backup into a NEW database: `pnpm backup:restore` restores and compares; `pnpm
// backup:prepare` ends the sessions and deletes again the accounts deleted since. Variables:
// RESTORE_TARGET_URL (the new database), RESTORE_IDENTITY_FILE (file with the private key),
// RESTORE_KEY (optional: which backup; the latest by default), BACKUP_S3_* (the bucket) and
// DATABASE_URL (the app's database, never the target).
import "dotenv/config";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { changedAccounts } from "../server/backups/deleted";
import { BACKUPS, goodBackups, type Manifest } from "../server/backups/policy";
import { prepareRestored, restoreBackup } from "../server/backups/restore";
import { backupStore } from "../server/backups/store";
import { sha256 } from "../server/backups/tools";

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing.`);
  return value;
}

async function restore() {
  const store = backupStore();
  if (!store) throw new Error("The BACKUP_S3_ variables are missing.");
  const folder = await mkdtemp(join(tmpdir(), "restore-"));
  try {
    const key = process.env.RESTORE_KEY || goodBackups(await store.list(BACKUPS))[0]?.dump;
    if (!key) throw new Error("There are no backups in the bucket.");
    const encryptedFile = join(folder, "backup.dump.age");
    await store.getFile(key, encryptedFile);
    const manifest = JSON.parse(
      await store.getText(key.replace(/\.dump\.age$/, ".json")),
    ) as Manifest;
    if ((await sha256(encryptedFile)) !== manifest.sha256) {
      throw new Error("The backup file has changed.");
    }
    const { differences, tables } = await restoreBackup({
      targetUrl: required("RESTORE_TARGET_URL"),
      liveUrl: process.env.DATABASE_URL,
      identityFile: required("RESTORE_IDENTITY_FILE"),
      encryptedFile,
      manifest,
      folder,
    });
    console.log(`Backup of ${manifest.takenAt} restored: ${tables} tables.`);
    if (differences.length > 0) {
      console.error("DIFFERENT from the original database:", differences);
      process.exitCode = 1;
    } else {
      console.log("Same rows in every table, indexes, constraints and migrations.");
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

async function prepare() {
  const { live, ...changed } = await changedAccounts(backupStore(), process.env.DATABASE_URL);
  if (!live) {
    console.warn(
      "The app's database did not answer. Accounts deleted since last night's job, or disabled since " +
        "the backup, may have come back: go through the list below before opening the app.",
    );
  }
  console.log(await prepareRestored(required("RESTORE_TARGET_URL"), changed));
  console.log("Passwords are the ones of the day of the backup.");
}

(process.argv[2] === "prepare" ? prepare() : restore()).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
