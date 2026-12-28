// The nightly job (pnpm jobs:nightly): backs up the database, then removes what has passed its
// time. Needs pg_dump 18 and age (backups/Dockerfile). On Mondays it says how the week went: if
// that email stops coming, the job has stopped.
import "dotenv/config";
import { sendAlert } from "../server/backups/alert";
import { recordDeleted } from "../server/backups/deleted";
import { BACKUPS, daysWithBackup } from "../server/backups/policy";
import { BackupError, runBackup } from "../server/backups/run";
import { backupStore } from "../server/backups/store";
import { withDb } from "../server/backups/tools";
import { cleanup } from "../server/jobs/cleanup";

async function backup() {
  const store = backupStore();
  const { DATABASE_URL: databaseUrl, BACKUP_PUBLIC_KEY: publicKey } = process.env;
  if (!store || !databaseUrl || !publicKey) {
    throw new BackupError("read the configuration", new Error("A variable is missing."));
  }
  const now = new Date();
  await withDb(databaseUrl, (db) => recordDeleted(store, db));
  const result = await runBackup({ databaseUrl, store, publicKey, now });
  console.log(
    `Backup done: ${result.key} (${result.manifest.bytes} bytes). ` +
      `${result.removed} old file(s) removed.`,
  );
  if (result.suspicious) {
    await sendAlert(
      "data seems to be missing",
      "The backup was made, but an account is missing or there are fewer than half the hours of " +
        "the last backups. If nobody deleted them, see docs/HOSTING.md to restore a backup.\n\n" +
        "No old backup was removed tonight.",
    );
  }
  if (now.getUTCDay() === 1) {
    const days = daysWithBackup(await store.list(BACKUPS), now);
    await sendAlert(
      `${days} of 7 made this week`,
      `There was a backup on ${days} of the last 7 days.` +
        (days < 7 ? " In the first week fewer is normal." : ""),
    );
  }
}

async function main() {
  try {
    await backup();
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
    const step = error instanceof BackupError ? error.step : "finish the job";
    await sendAlert(
      "tonight's backup failed",
      `It failed to ${step}. The previous backups are still there.\n\n` +
        "The full error is in the logs of the nightly job.",
    ).catch((alertError) => console.error(alertError));
  }
  // Even without a backup: the time limits still count.
  console.log(await withDb(process.env.DATABASE_URL!, (db) => cleanup(db)));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
