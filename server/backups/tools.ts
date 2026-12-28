import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "@/generated/prisma/client";
import type { Manifest } from "./policy";

/**
 * The connection goes in environment variables, not on the command line (visible in the process
 * list). `?schema=` belongs to Prisma: pg_dump does not know it.
 */
export function pgEnv(databaseUrl: string): Record<string, string> {
  const url = parseUrl(databaseUrl);
  const sslmode = url.searchParams.get("sslmode");
  return {
    PGHOST: url.hostname,
    PGPORT: url.port || "5432",
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: url.pathname.slice(1),
    ...(sslmode && { PGSSLMODE: sslmode }),
  };
}

/** Node's error carries the whole URL, with the password: replaced by one without it. */
function parseUrl(databaseUrl: string) {
  if (!URL.canParse(databaseUrl)) throw new Error("The database URL is not valid.");
  return new URL(databaseUrl);
}

/**
 * Prisma client for a database. With `sslmode=require`, encrypts without demanding a certificate
 * from a known authority, like pg_restore: managed Postgres often uses its own.
 */
export async function withDb<T>(databaseUrl: string, work: (db: PrismaClient) => Promise<T>) {
  const url = parseUrl(databaseUrl);
  if (url.searchParams.get("sslmode") === "require") url.searchParams.set("uselibpqcompat", "true");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.toString() }) });
  try {
    return await work(db);
  } finally {
    await db.$disconnect();
  }
}

/** Runs a program to the end. If it fails, what it wrote stays only in the logs. */
export async function command(name: string, args: string[], env: Record<string, string> = {}) {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(name, args, {
      env: { ...process.env, ...env },
      stdio: ["ignore", "ignore", "inherit"],
    });
    child.on("error", reject);
    child.on("close", (code, signal) =>
      code === 0 ? resolve() : reject(new Error(`${name} exited with ${code ?? signal}.`)),
    );
  });
}

export async function sha256(path: string) {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}

/** Accounts, counting those deleted on request (so the number only goes down by accident), hours. */
export async function countReal(tx: Prisma.TransactionClient): Promise<Manifest["real"]> {
  const [users, deleted, entries] = [
    await tx.user.count(),
    await tx.deletedAccount.count(),
    await tx.entry.count(),
  ];
  return { User: users + deleted, Entry: entries };
}

/** What is compared between the database and the backup: counts, never content. */
export async function describeDatabase(
  tx: Prisma.TransactionClient,
): Promise<Pick<Manifest, "postgres" | "tables" | "indexes" | "constraints" | "migrations">> {
  const names = await tx.$queryRaw<{ name: string }[]>`
    select tablename as name from pg_tables where schemaname = 'public' order by 1`;
  const tables: Record<string, number> = {};
  for (const { name } of names) {
    const quoted = `"public"."${name.replaceAll('"', '""')}"`;
    const [row] = await tx.$queryRawUnsafe<{ n: number }[]>(
      `select count(*)::float8 as n from ${quoted}`,
    );
    tables[name] = row!.n;
  }
  const [shape] = await tx.$queryRaw<{ postgres: string; indexes: number; constraints: number }[]>`
    select current_setting('server_version') as postgres,
      (select count(*)::int from pg_index i join pg_class c on c.oid = i.indexrelid
        where c.relnamespace = 'public'::regnamespace and i.indisvalid) as indexes,
      (select count(*)::int from pg_constraint
        where connamespace = 'public'::regnamespace and contype <> 'n' and convalidated)
        as constraints`;
  const migrations = names.some((t) => t.name === "_prisma_migrations")
    ? await tx.$queryRaw<{ name: string }[]>`
        select migration_name as name from _prisma_migrations
        where finished_at is not null and rolled_back_at is null order by 1`
    : [];
  return { ...shape!, tables, migrations: migrations.map((m) => m.name) };
}
