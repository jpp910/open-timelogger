import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BACKUPS,
  backupKeys,
  expiredKeys,
  goodBackups,
  isSuspicious,
  type Manifest,
} from "./policy";
import type { BackupStore } from "./store";
import { command, countReal, describeDatabase, pgEnv, sha256, withDb } from "./tools";

// The daily backup. Only reads the database. It is encrypted with the owner's public key; the
// private one is not on the server, and without it the backup does not open. Old ones are only
// deleted after the new one is in the bucket and checked.

const HALF_HOUR = 30 * 60_000;
const PROOF = "This key opens the time logger backups.\n";

/**
 * The step where it failed: this is what goes in the notice email (the rest stays in the logs).
 */
export class BackupError extends Error {
  constructor(
    public readonly step: string,
    cause: unknown,
  ) {
    super(`Backup: failed to ${step}.`, { cause });
    this.name = "BackupError";
  }
}

async function step<T>(name: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw error instanceof BackupError ? error : new BackupError(name, error);
  }
}

export type BackupDeps = {
  databaseUrl: string;
  store: BackupStore;
  publicKey: string;
  now: Date;
};

export async function runBackup(deps: BackupDeps) {
  const { store, now } = deps;
  const publicKey = deps.publicKey.trim();
  await step("read the public key", async () => {
    // Without showing the value: if someone puts the private one here, it must not end up in the
    // logs.
    if (!/^age1[0-9a-z]{58,}$/.test(publicKey)) throw new Error("Not an age public key.");
  });
  const folder = await mkdtemp(join(tmpdir(), "backup-"));
  const dump = join(folder, "database.dump");
  const encrypted = join(folder, "database.dump.age");
  const keys = backupKeys(now);
  try {
    const description = await step("copy the database", () => dumpDatabase(deps.databaseUrl, dump));
    // Reads the backup from start to end, without restoring it anywhere: a truncated backup fails
    // here.
    await step("check the backup", () => command("pg_restore", ["-f", "/dev/null", dump]));
    await step("encrypt", () => command("age", ["-r", publicKey, "-o", encrypted, dump]));

    const manifest: Manifest = {
      takenAt: now.toISOString(),
      ...description,
      bytes: (await stat(dump)).size,
      sha256: await sha256(encrypted),
    };
    await step("upload to the bucket", async () => {
      try {
        await store.putFile(keys.dump, encrypted);
        const back = join(folder, "back.age");
        await store.getFile(keys.dump, back);
        if ((await sha256(back)) !== manifest.sha256) throw new Error("It arrived different.");
      } catch (error) {
        await store.remove([keys.dump]).catch(() => {});
        throw error;
      }
      await putProof(store, publicKey, folder);
    });

    // The summary last: from here on the backup counts as good.
    await step("upload to the bucket", () =>
      store.putText(keys.manifest, JSON.stringify(manifest, null, 2)),
    );
    const { suspicious, removed } = await step("review the old backups", () =>
      removeOld(store, keys.manifest, manifest, now),
    );
    return { key: keys.dump, manifest, suspicious, removed };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

async function removeOld(store: BackupStore, key: string, manifest: Manifest, now: Date) {
  const before = await store.list(BACKUPS);
  const recent: Manifest[] = [];
  for (const b of goodBackups(before.filter((k) => k !== key)).slice(0, 7)) {
    recent.push(JSON.parse(await store.getText(b.manifest)) as Manifest);
  }
  // Data may have been lost: while in doubt, no good backup is deleted.
  const suspicious = isSuspicious(
    manifest.real,
    recent.map((m) => m.real),
  );
  const old = suspicious ? [] : expiredKeys(before, now);
  await store.remove(old);
  return { suspicious, removed: old.length };
}

/** pg_dump and counts from the same instant: the backup uses this transaction's snapshot. */
async function dumpDatabase(databaseUrl: string, path: string) {
  return withDb(databaseUrl, (db) =>
    db.$transaction(
      async (tx) => {
        await tx.$executeRaw`set transaction read only`;
        const [snapshot] = await tx.$queryRaw<{ id: string }[]>`
          select pg_export_snapshot() as id`;
        const description = await describeDatabase(tx);
        if (Object.keys(description.tables).length === 0)
          throw new Error("The database has no tables.");
        await command(
          "pg_dump",
          ["-Fc", "--no-owner", "--no-privileges", `--snapshot=${snapshot!.id}`, "-f", path],
          pgEnv(databaseUrl),
        );
        return { ...description, real: await countReal(tx) };
      },
      { isolationLevel: "RepeatableRead", maxWait: 30_000, timeout: HALF_HOUR },
    ),
  );
}

/** A phrase encrypted with the same key: the owner uses it to confirm that theirs opens it. */
async function putProof(store: BackupStore, publicKey: string, folder: string) {
  const key = `proof/${publicKey.slice(-12)}.txt.age`;
  if ((await store.list(key)).length > 0) return;
  const text = join(folder, "proof.txt");
  await writeFile(text, PROOF);
  await command("age", ["-r", publicKey, "-o", `${text}.age`, text]);
  await store.putFile(key, `${text}.age`);
}
