import { execSync } from "node:child_process";
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client";

// Prepares the test database (TEST_DATABASE_URL): creates it if it does not exist and applies the
// migrations. Never touches the development database.
export async function prepareTestDatabase() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is missing from .env (see .env.example).");
  const target = new URL(url);
  const dbName = target.pathname.slice(1);
  if (!dbName.endsWith("_test")) {
    throw new Error(`For safety, the test database name must end in _test (it is "${dbName}").`);
  }

  const admin = new URL(url);
  admin.pathname = "/postgres";
  admin.search = "";
  const client = new PrismaClient({
    adapter: new PrismaPg({ connectionString: admin.toString() }),
  });
  try {
    const exists = await client.$queryRaw<{ n: number }[]>`
      select count(*)::int as n from pg_database where datname = ${dbName}`;
    if (exists[0]?.n === 0) await client.$executeRawUnsafe(`CREATE DATABASE "${dbName}"`);
  } finally {
    await client.$disconnect();
  }

  execSync("pnpm exec prisma migrate deploy", {
    stdio: "pipe",
    env: { ...process.env, DATABASE_URL: url },
  });
}

/** Global Vitest setup (integration project). */
export default prepareTestDatabase;
