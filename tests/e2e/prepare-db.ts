import "dotenv/config";
import { sampleState } from "@/core/sample";
import { writeState } from "@/server/data/import";
import { createAccount } from "../accounts";
import { resetTestDb, testDb } from "../integration/db";
import prepareTestDatabase from "../integration/global-setup";
import { ACCOUNTS, emailOf, SIZES } from "./constants";

// Made-up accounts in the test database (never the development one).
async function main() {
  await prepareTestDatabase();
  await resetTestDb();
  for (const size of SIZES) {
    for (const account of ACCOUNTS) {
      const id = await createAccount(testDb, emailOf(account, size), {
        isAdmin: account === "admin",
      });
      if (account !== "journey") {
        await writeState(testDb, id, sampleState(new Date().toISOString(), "Europe/Lisbon"));
      }
    }
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => testDb.$disconnect());
