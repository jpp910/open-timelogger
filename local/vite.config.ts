import { cpSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import demo from "../demo/vite.config";

// The PC edition (docs/LOCAL.md), in two builds: the page, with the same swaps as the demo, and the
// program, in one file that needs nothing but Node.
const local = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(local, "dist");

export default defineConfig(({ mode }) =>
  mode === "program"
    ? {
        root: local,
        envDir: local,
        envPrefix: "LOCAL_",
        publicDir: false,
        css: { postcss: {} },
        resolve: { alias: demo.resolve!.alias },
        ssr: { noExternal: true },
        build: {
          ssr: "cli.ts",
          outDir: dist,
          // The page is there already.
          emptyOutDir: false,
          target: "node22",
          rolldownOptions: { output: { entryFileNames: "timelogger.mjs" } },
        },
        plugins: [
          {
            name: "launcher",
            closeBundle: () =>
              cpSync(path.join(local, "launch.mjs"), path.join(dist, "launch.mjs")),
          },
        ],
      }
    : {
        ...demo,
        root: local,
        envDir: local,
        envPrefix: "LOCAL_",
        base: "/",
        build: { ...demo.build, outDir: path.join(dist, "site") },
      },
);
