import type { PrismaClient } from "@/generated/prisma/client";
import type { BackupStore } from "./store";
import { withDb } from "./tools";

// Accounts deleted on request must not come back with an old backup. Their ids (nothing else) are
// also kept in the bucket, outside the database that would be lost.

const FOLDER = "deleted-accounts/";

export async function recordDeleted(store: BackupStore, db: PrismaClient) {
  const known = new Set(await deletedInBucket(store));
  for (const { userId } of await db.deletedAccount.findMany({ select: { userId: true } })) {
    if (!known.has(userId)) await store.putText(`${FOLDER}${userId}`, userId);
  }
}

const deletedInBucket = async (store: BackupStore) =>
  (await store.list(FOLDER)).map((key) => key.slice(FOLDER.length));

/**
 * Accounts deleted or disabled since the backup, as far as is known: the bucket's list (deleted
 * only) and, if it still answers, the app's own database.
 */
export async function changedAccounts(store: BackupStore | null, liveUrl: string | undefined) {
  const ids = new Set(store ? await deletedInBucket(store) : []);
  let disabled: string[] = [];
  let live = false;
  if (liveUrl) {
    try {
      const rows = await withDb(liveUrl, (db) => db.deletedAccount.findMany());
      for (const { userId } of rows) ids.add(userId);
      const off = await withDb(liveUrl, (db) =>
        db.user.findMany({ where: { disabledAt: { not: null } }, select: { id: true } }),
      );
      disabled = off.map((u) => u.id);
      live = true;
    } catch {
      // The database is gone: that is why someone is restoring.
    }
  }
  return { deleted: [...ids], disabled, live };
}
