import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// The demo: the app's own screens and rules, all in the browser (docs/DEMO.md). Only what talks to
// Next or to the server is swapped, by alias.
const demo = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(demo, "..");
const file = (...parts: string[]) => path.join(...parts).replaceAll("\\", "/");

export default defineConfig({
  root: demo,
  // Relative addresses: it works at the root of a site or inside a folder.
  base: "./",
  // Nothing from the app's .env goes into the demo.
  envDir: demo,
  envPrefix: "DEMO_",
  css: { postcss: root },
  resolve: {
    alias: [
      { find: /^next-intl$/, replacement: "use-intl" },
      { find: /^@\/i18n\/navigation$/, replacement: file(demo, "navigation.tsx") },
      { find: /^@\/lib\/use-search$/, replacement: file(demo, "use-search.ts") },
      { find: /^@\//, replacement: `${file(root)}/` },
    ],
  },
  build: {
    outDir: path.join(demo, "dist"),
    emptyOutDir: true,
    // Fonts always as files: the policy does not allow "data:" ones.
    assetsInlineLimit: 0,
    license: { fileName: "licences.txt" },
    chunkSizeWarningLimit: 1500,
    rolldownOptions: {
      onLog: (level, log, show) => {
        if (log.code !== "MODULE_LEVEL_DIRECTIVE") show(level, log);
      },
    },
  },
  server: { fs: { allow: [root] } },
});
