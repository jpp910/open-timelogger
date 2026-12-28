import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const shared = {
  exclude: ["node_modules/**", "demo/tests/**", ".next/**", "tests/e2e/**", "generated/**"],
  // The tests' emails go to their own outbox (never the development one).
  env: {
    TZ: "UTC",
    EMAIL_OUTBOX_FILE: join(tmpdir(), "time-logger-vitest-outbox.jsonl"),
  },
};

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    // "server-only" only exists for Next; in the tests it is an empty module.
    alias: {
      "server-only": fileURLToPath(new URL("./tests/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["**/*.test.ts", "**/*.test.tsx"],
          exclude: [...shared.exclude, "**/*.int.test.ts"],
          environment: "node",
          env: shared.env,
        },
      },
      {
        extends: true,
        test: {
          // Real database (Docker): pnpm db:up before running.
          name: "integration",
          include: ["**/*.int.test.ts"],
          exclude: shared.exclude,
          environment: "node",
          env: shared.env,
          globalSetup: ["./tests/integration/global-setup.ts"],
          fileParallelism: false,
          testTimeout: 20_000,
          hookTimeout: 120_000,
        },
      },
    ],
  },
});
