import type { PrismaClient } from "@/generated/prisma/client";
import type { Manifest } from "./policy";
import { command, describeDatabase, pgEnv, withDb } from "./tools";

// Restores a backup, always into a new and empty database. The app only switches to it after
// everything is checked.

const sameDatabase = (a: string, b: string) => {
  const [x, y] = [pgEnv(a), pgEnv(b)];
  return x.PGHOST === y.PGHOST && x.PGPORT === y.PGPORT && x.PGDATABASE === y.PGDATABASE;
};

/**
 * Mark on the new database (a comment, which does not go into backups): only a freshly restored
 * database can be prepared. Without it, a wrong URL would end everyone's sessions.
 */
const MARK = "restored from a backup, not prepared yet";
const setMark = (db: PrismaClient, databaseUrl: string, text: string | null) =>
  db.$executeRawUnsafe(
    `COMMENT ON DATABASE "${pgEnv(databaseUrl).PGDATABASE!.replaceAll('"', '""')}" IS ${text ? `'${text}'` : "NULL"}`,
  );

export async function restoreBackup(options: {
  /** The new database. */
  targetUrl: string;
  /** The database the app uses, when known: it can never be the target. */
  liveUrl?: string;
  /** age identity (the private key), in a file that never leaves its place. */
  identityFile: string;
  encryptedFile: string;
  manifest: Manifest;
  folder: string;
}) {
  const { targetUrl, liveUrl, manifest } = options;
  if (liveUrl && sameDatabase(targetUrl, liveUrl)) {
    throw new Error(
      "The target is the database the app is using. Always restore into a new database.",
    );
  }
  await withDb(targetUrl, async (db) => {
    const [row] = await db.$queryRaw<{ n: number }[]>`
      select count(*)::int as n from pg_tables
      where schemaname not in ('pg_catalog', 'information_schema')`;
    if (row!.n > 0)
      throw new Error("The target database already has tables. Restore only into an empty one.");
  });

  const dump = `${options.folder}/database.dump`;
  await command("age", ["-d", "-i", options.identityFile, "-o", dump, options.encryptedFile]);
  await command(
    "pg_restore",
    [
      "--exit-on-error",
      "--single-transaction",
      "--no-owner",
      "--no-privileges",
      ...["-d", pgEnv(targetUrl).PGDATABASE!, dump],
    ],
    pgEnv(targetUrl),
  );
  return withDb(targetUrl, async (db) => {
    const now = await db.$transaction((tx) => describeDatabase(tx), { timeout: 30 * 60_000 });
    const differences = compare(manifest, now);
    if (differences.length === 0) await setMark(db, targetUrl, MARK);
    return { differences, tables: Object.keys(now.tables).length };
  });
}

/** What the restored database has that differs from the moment of the backup. */
export function compare(
  expected: Pick<Manifest, "tables" | "indexes" | "constraints" | "migrations">,
  actual: Pick<Manifest, "tables" | "indexes" | "constraints" | "migrations">,
) {
  const differences: string[] = [];
  const names = new Set([...Object.keys(expected.tables), ...Object.keys(actual.tables)]);
  for (const name of names) {
    const [a, b] = [expected.tables[name], actual.tables[name]];
    if (a !== b) differences.push(`${name}: ${a ?? "did not exist"} → ${b ?? "missing"}`);
  }
  for (const key of ["indexes", "constraints"] as const) {
    if (expected[key] !== actual[key]) {
      differences.push(`${key}: ${expected[key]} → ${actual[key]}`);
    }
  }
  if (expected.migrations.join() !== actual.migrations.join()) {
    differences.push("different migrations");
  }
  return differences;
}

/**
 * Before opening the app with the restored database: ends the sessions, cancels codes and
 * invitations, and deletes or disables again the accounts that were since.
 */
export async function prepareRestored(
  targetUrl: string,
  changed: { deleted: string[]; disabled: string[] },
) {
  return withDb(targetUrl, async (db) => {
    const [row] = await db.$queryRaw<{ mark: string | null }[]>`
      select shobj_description(oid, 'pg_database') as mark
      from pg_database where datname = current_database()`;
    if (row!.mark !== MARK) {
      throw new Error(
        "This database was not just restored, or was already prepared. Nothing changed.",
      );
    }
    const result = await db.$transaction(async (tx) => {
      const sessions = await tx.session.deleteMany();
      await tx.verification.deleteMany();
      await tx.invite.deleteMany({ where: { acceptedAt: null } });
      const back = await tx.user.findMany({
        where: { id: { in: changed.deleted } },
        select: { id: true, email: true },
      });
      const ids = back.map((u) => u.id);
      await tx.invite.deleteMany({ where: { email: { in: back.map((u) => u.email) } } });
      await tx.user.deleteMany({ where: { id: { in: ids } } });
      await tx.deletedAccount.createMany({
        data: ids.map((userId) => ({ userId })),
        skipDuplicates: true,
      });
      const off = await tx.user.updateMany({
        where: { id: { in: changed.disabled }, disabledAt: null },
        data: { disabledAt: new Date() },
      });
      return {
        sessionsEnded: sessions.count,
        accountsDeletedAgain: ids.length,
        accountsDisabledAgain: off.count,
        accounts: await tx.user.count(),
        entries: await tx.entry.count(),
        // To go through before opening the app.
        canSignIn: (
          await tx.user.findMany({ where: { disabledAt: null }, select: { email: true } })
        ).map((u) => u.email),
      };
    });
    await setMark(db, targetUrl, null);
    return result;
  });
}
