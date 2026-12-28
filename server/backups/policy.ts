// Database backup rules: one per day, kept for 30 days. Each backup is two files in the bucket: the
// .dump.age (the database, encrypted) and the .json (counts, without personal data). The .json is
// written last, after everything is checked: a backup without it does not count as good.

/** Folder of the backups in the bucket. */
export const BACKUPS = "backups/";

export const RETENTION_DAYS = 30;

const DAY = 24 * 60 * 60_000;
const NAME = /(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})Z(\.dump\.age|\.json)$/;

export type Manifest = {
  takenAt: string;
  postgres: string;
  /** Size of the copied database, before encryption. */
  bytes: number;
  /** Of the encrypted file, as it is in the bucket. */
  sha256: string;
  /** Rows of each table at the moment of the backup. */
  tables: Record<string, number>;
  /** Those of the essential tables: they show whether data is missing. */
  real: Record<string, number>;
  indexes: number;
  constraints: number;
  migrations: string[];
};

export function backupKeys(now: Date) {
  const stamp = now.toISOString().slice(0, 16).replace(":", "");
  return { dump: `${BACKUPS}${stamp}Z.dump.age`, manifest: `${BACKUPS}${stamp}Z.json` };
}

function takenAt(key: string): Date | null {
  const m = NAME.exec(key);
  return m ? new Date(`${m[1]}T${m[2]}:${m[3]}:00Z`) : null;
}

/** Complete backups (with both files), newest to oldest. */
export function goodBackups(keys: string[]) {
  const all = new Set(keys);
  return keys
    .filter((k) => k.endsWith(".json"))
    .map((manifest) => ({ manifest, dump: manifest.replace(/\.json$/, ".dump.age") }))
    .filter((b) => all.has(b.dump))
    .flatMap((b) => {
      const at = takenAt(b.manifest);
      return at ? [{ ...b, at }] : [];
    })
    .sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** Backup files older than 30 days. Anything without a backup name is never deleted. */
export function expiredKeys(keys: string[], now: Date, days = RETENTION_DAYS) {
  const limit = now.getTime() - days * DAY;
  return keys.filter((k) => {
    const at = takenAt(k);
    return !!at && at.getTime() < limit;
  });
}

/**
 * Data may have been lost: an account nobody deleted is missing, or there are fewer than half the
 * hours of the largest of the last 7 backups.
 */
export function isSuspicious(now: Manifest["real"], recent: Manifest["real"][]) {
  return Object.entries(now).some(([table, rows]) => {
    const before = Math.max(0, ...recent.map((r) => r[table] ?? 0));
    return table === "User" ? rows < before : rows < before / 2;
  });
}

/** On how many of the last 7 days (today included) there was a good backup. */
export function daysWithBackup(keys: string[], now: Date) {
  const days = new Set(goodBackups(keys).map((b) => b.at.toISOString().slice(0, 10)));
  return Array.from({ length: 7 }, (_, i) =>
    new Date(now.getTime() - i * DAY).toISOString().slice(0, 10),
  ).filter((d) => days.has(d)).length;
}
