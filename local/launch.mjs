// What the shortcuts run. It stays the same when the program is updated: it only finds the active
// version and hands over to it.
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = import.meta.dirname;
const { active } = JSON.parse(readFileSync(path.join(root, "version.json"), "utf8"));
const program = path.join(root, "versions", active, "timelogger.mjs");
process.argv = [process.argv[0], program, process.argv[2] ?? "open", root];
await import(pathToFileURL(program).href);
