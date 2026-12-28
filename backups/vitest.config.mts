import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Runs only inside the image (compose.test.yml): needs pg_dump 18 and age.
export default defineConfig({
  root: fileURLToPath(new URL("..", import.meta.url)),
  cacheDir: "/tmp/vitest",
  resolve: {
    tsconfigPaths: true,
    alias: {
      "server-only": fileURLToPath(new URL("../tests/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    include: ["backups/*.docker.ts"],
    globalSetup: ["./tests/integration/global-setup.ts"],
    environment: "node",
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
