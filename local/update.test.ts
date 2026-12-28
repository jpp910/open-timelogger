import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { readActive, writeActive } from "./config";
import { openStore } from "./store";
import { hours, place, project } from "./test-helpers";
import { sumOf, update, type Steps } from "./update";

vi.spyOn(console, "error").mockImplementation(() => undefined);

async function installed(steps: Partial<Steps> = {}) {
  const p = await place();
  await p.store.run(project("A"));
  const id = (await p.store.read()).state.projects[0]!.id;
  await p.store.run(hours(id, "09:00", "10:20"));
  await writeActive(p.root, "v1");
  const built = path.join(p.root, "built");
  await mkdir(built);
  await writeFile(path.join(built, "timelogger.mjs"), "// v2");
  const calls: string[] = [];
  const all: Steps = {
    build: async () => ({ version: "v2", folder: built }),
    check: (_version, folder) => sumOf(folder),
    start: async () => {
      const version = await readActive(p.root);
      calls.push(`start ${version}`);
      return { version, problem: null };
    },
    stop: async () => void calls.push("stop"),
    ...steps,
  };
  const before = await readFile(p.file, "utf8");
  return {
    ...p,
    calls,
    before,
    go: () => update(p.root, all),
    now: () => readFile(p.file, "utf8"),
  };
}

describe("atualizar", () => {
  it("troca de versão com o programa parado e uma cópia feita antes", async () => {
    const p = await installed();
    expect(await p.go()).toBe("updated");
    expect(p.calls).toEqual(["stop", "start v2"]);
    expect(await readFile(path.join(p.root, "versions", "v2", "timelogger.mjs"), "utf8")).toBe(
      "// v2",
    );
    const [copy] = await readdir(path.join(p.data, "before-update"));
    expect(await readFile(path.join(p.data, "before-update", copy!), "utf8")).toBe(p.before);
    expect(await p.now()).toBe(p.before);
  });

  it("se a versão nova não vir as mesmas horas, fica a anterior", async () => {
    const p = await installed({
      check: async (_v, folder) => ({ ...(await sumOf(folder)), minutes: 79 }),
    });
    expect(await p.go()).toBe("kept");
    expect(p.calls).toEqual(["stop", "start v1"]);
    expect(await p.now()).toBe(p.before);
  });

  it("se a versão nova arrancar mal depois de mexer nas horas, voltam as de antes", async () => {
    const p = await installed();
    let tries = 0;
    const calls: string[] = [];
    const result = await update(p.root, {
      build: async () => ({ version: "v2", folder: path.join(p.root, "built") }),
      check: (_v, folder) => sumOf(folder),
      start: async () => {
        const version = await readActive(p.root);
        calls.push(version);
        if (tries++ === 0) {
          await openStore(p.data).run(project("Estranho"));
          return { version, problem: "damaged" };
        }
        return { version, problem: null };
      },
      stop: async () => undefined,
    });
    expect(result).toBe("kept");
    expect(calls).toEqual(["v2", "v1"]);
    expect(await p.now()).toBe(p.before);
  });

  it("se não conseguir descarregar ou construir, nem chega a parar o programa", async () => {
    const p = await installed({ build: () => Promise.reject(new Error("sem internet")) });
    await expect(p.go()).rejects.toThrow("sem internet");
    expect(p.calls).toEqual([]);
    expect(await readActive(p.root)).toBe("v1");
  });

  it("sem versão nova, só garante que o programa está aberto", async () => {
    const p = await installed({ build: async () => ({ version: "v1", folder: "" }) });
    expect(await p.go()).toBe("same");
    expect(p.calls).toEqual(["start v1"]);
  });
});
