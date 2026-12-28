import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

// Client for the test database (TEST_DATABASE_URL), unscoped, to prepare data.
export const testDb = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.TEST_DATABASE_URL }),
});

/** Empties every table of the test database (never the development one). */
export async function resetTestDb() {
  if (!process.env.TEST_DATABASE_URL?.includes("_test")) {
    throw new Error("resetTestDb only runs on the test database.");
  }
  const tables = await testDb.$queryRaw<{ tablename: string }[]>`
    select tablename from pg_tables
    where schemaname = 'public' and tablename <> '_prisma_migrations'`;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(", ");
  if (list) await testDb.$executeRawUnsafe(`TRUNCATE ${list} CASCADE`);
}
