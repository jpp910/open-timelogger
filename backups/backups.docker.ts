import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { sampleState } from "@/core/sample";
import { deleteAccount } from "@/server/data/accounts";
import { writeState } from "@/server/data/import";
import { changedAccounts, recordDeleted } from "@/server/backups/deleted";
import { BACKUPS, type Manifest } from "@/server/backups/policy";
import { prepareRestored, restoreBackup } from "@/server/backups/restore";
import { runBackup } from "@/server/backups/run";
import { backupStore } from "@/server/backups/store";
import { withDb } from "@/server/backups/tools";
import { resetTestDb, testDb } from "@/tests/integration/db";

// The whole way, with real programs: Postgres 18, encryption, bucket and a restore into an empty
// database (pnpm test:backups).

const LIVE = process.env.TEST_DATABASE_URL!;
const KEY = "/tmp/identity";
const store = backupStore()!;
const night = (day: number) => new Date(Date.UTC(2026, 11, day, 2));
let publicKey = "";

const newDatabase = async (name: string) => {
  await testDb.$executeRawUnsafe(`drop database if exists "${name}"`);
  await testDb.$executeRawUnsafe(`create database "${name}"`);
  return LIVE.replace("source_test", name);
};

async function restore(name: string, key: string) {
  const targetUrl = await newDatabase(name);
  const encryptedFile = `/tmp/${name}.age`;
  await store.getFile(key, encryptedFile);
  const manifest = JSON.parse(await store.getText(key.replace(".dump.age", ".json"))) as Manifest;
  const options = { targetUrl, liveUrl: LIVE, identityFile: KEY, encryptedFile, manifest };
  return { targetUrl, ...(await restoreBackup({ ...options, folder: "/tmp" })) };
}

beforeAll(async () => {
  execFileSync("age-keygen", ["-o", KEY], { stdio: "ignore" });
  publicKey = execFileSync("age-keygen", ["-y", KEY]).toString().trim();
  await resetTestDb();
  for (const [id, isAdmin] of [
    ["ana", true],
    ["rui", false],
  ] as const) {
    await testDb.user.create({ data: { id, name: id, email: `${id}@example.test`, isAdmin } });
    await writeState(testDb, id, sampleState("2026-12-20T12:00:00Z", "Europe/Lisbon"));
  }
  await testDb.session.create({
    data: { id: "s", token: "t", userId: "ana", expiresAt: new Date("2030-01-01") },
  });
});

describe("cópia de segurança e reposição", () => {
  it("a cópia vai encriptada e repõe-se igual numa base nova", async () => {
    const { key, manifest } = await runBackup({
      databaseUrl: LIVE,
      store,
      publicKey,
      now: night(20),
    });
    expect(manifest.real.User).toBe(2);
    await store.getFile(key, "/tmp/raw");
    const raw = readFileSync("/tmp/raw").toString("latin1");
    expect(raw.startsWith("age-encryption.org/v1")).toBe(true);
    expect(raw).not.toContain("ana@example.test");
    expect((await restore("restored_a", key)).differences).toEqual([]);
  });

  it("uma conta apagada depois da cópia não volta, e as sessões acabam", async () => {
    const { key } = await runBackup({ databaseUrl: LIVE, store, publicKey, now: night(21) });
    expect(await deleteAccount(testDb, "rui")).toEqual({ ok: true });
    // Even without the database, the bucket knows.
    await recordDeleted(store, testDb);
    const { live, ...changed } = await changedAccounts(store, "postgresql://x:x@localhost:1/none");
    expect({ ...changed, live }).toEqual({ deleted: ["rui"], disabled: [], live: false });
    const { targetUrl } = await restore("restored_b", key);
    const result = await prepareRestored(targetUrl, changed);
    expect(result).toMatchObject({ sessionsEnded: 1, accountsDeletedAgain: 1, accounts: 1 });
    await withDb(targetUrl, async (db) => {
      expect(await db.entry.count({ where: { userId: "rui" } })).toBe(0);
      expect(await db.entry.count({ where: { userId: "ana" } })).toBeGreaterThan(50);
    });
    await expect(prepareRestored(targetUrl, changed)).rejects.toThrow("already prepared");
  });

  it("nunca repõe por cima da base da aplicação nem de uma base com dados", async () => {
    const options = { identityFile: KEY, encryptedFile: "x", manifest: {} as Manifest };
    const to = (targetUrl: string, liveUrl?: string) =>
      restoreBackup({ ...options, targetUrl, liveUrl, folder: "/tmp" });
    await expect(to(LIVE, LIVE)).rejects.toThrow("new database");
    await expect(to(LIVE)).rejects.toThrow("already has tables");
  });

  it("se faltarem dados, avisa e não apaga nenhuma cópia antiga", async () => {
    await testDb.entry.deleteMany();
    const later = await runBackup({
      databaseUrl: LIVE,
      store,
      publicKey,
      now: new Date(Date.UTC(2027, 1, 1, 2)),
    });
    expect(later).toMatchObject({ suspicious: true, removed: 0 });
    expect((await store.list(BACKUPS)).length).toBe(6);
  });

  it("uma chave que não é pública é recusada sem aparecer no erro", async () => {
    const secret = readFileSync(KEY, "utf8");
    const error = await runBackup({
      databaseUrl: LIVE,
      store,
      publicKey: secret,
      now: night(22),
    }).catch((e: Error) => e);
    expect(String(error)).toContain("read the public key");
    expect(`${String(error)}${String((error as Error).cause)}`).not.toContain("AGE-SECRET-KEY");
  });

  it("uma conta desativada depois da cópia continua desativada", async () => {
    await testDb.user.create({ data: { id: "eva", name: "eva", email: "eva@example.test" } });
    const { key } = await runBackup({
      databaseUrl: LIVE,
      store,
      publicKey,
      now: new Date(Date.UTC(2027, 1, 2, 2)),
    });
    await testDb.user.update({ where: { id: "eva" }, data: { disabledAt: new Date() } });
    const { live, ...changed } = await changedAccounts(store, LIVE);
    expect(live).toBe(true);
    const { targetUrl } = await restore("restored_c", key);
    const result = await prepareRestored(targetUrl, changed);
    expect(result).toMatchObject({ accountsDisabledAgain: 1, canSignIn: ["ana@example.test"] });
  });
});
