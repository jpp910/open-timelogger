import { spawnSync } from "node:child_process";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { readActive, writeActive } from "./config";
import { sameDisk } from "./install";
import { lockUpdate, mustWait, PASS } from "./lock";
import { hours, place, project } from "./test-helpers";
import { readState, writeState } from "./state-file";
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
    id,
    calls,
    before,
    go: () => update(p.root, all),
    now: () => readFile(p.file, "utf8"),
    active: () => readActive(p.root),
  };
}
type Installed = Awaited<ReturnType<typeof installed>>;

/** The new version starts, does something and does not work well. The old one starts well. */
const badStart = (p: () => Installed, first: () => Promise<unknown>) => {
  let tries = 0;
  return async () => {
    const version = await p().active();
    if (tries++ > 0) return { version, problem: null };
    await first();
    return { version, problem: "damaged" };
  };
};

describe("atualizar", () => {
  it("troca de versão com o programa parado e uma cópia feita antes", async () => {
    const p = await installed();
    expect(await p.go()).toEqual({ end: "updated" });
    expect(p.calls).toEqual(["stop", "start v2"]);
    const program = path.join(p.root, "versions", "v2", "timelogger.mjs");
    expect(await readFile(program, "utf8")).toBe("// v2");
    const [copy] = await readdir(path.join(p.data, "before-update"));
    expect(await readFile(path.join(p.data, "before-update", copy!), "utf8")).toBe(p.before);
    expect(await p.now()).toBe(p.before);
  });

  it("o número de controlo é o das versões já instaladas, que o comparam como texto", async () => {
    const p = await installed();
    const { state, savedAt } = await readState(p.file);
    const [first] = state.entries;
    // Three times 1:00:20,5 or so, at 50 €: the screen says 150,50 €.
    const entries = [3620.5, 3620.5, 3613.5].map((s, i) => ({
      ...first!,
      id: `e${i}`,
      rateCents: 5000,
      endedAt: new Date(Date.parse(first!.startedAt) + s * 1000).toISOString(),
    }));
    await writeState(p.file, { ...state, entries }, savedAt);
    expect(JSON.stringify(await sumOf(p.data))).toBe(
      '{"projects":1,"entries":3,"minutes":180,"cents":15000}',
    );
  });

  it("uma versão que corte os segundos dos registos é recusada", async () => {
    const p = await installed({
      check: async (_v, folder) => {
        const file = path.join(folder, "hours.json");
        const { state, savedAt } = await readState(file);
        const entries = state.entries.map((e) => ({
          ...e,
          endedAt: new Date(Date.parse(e.endedAt) + 20_000).toISOString(),
        }));
        await writeState(file, { ...state, entries }, savedAt);
        return sumOf(folder);
      },
    });
    expect(await p.go()).toMatchObject({ end: "kept", different: false, aside: null });
    expect(await p.active()).toBe("v1");
    expect(await p.now()).toBe(p.before);
  });

  it("se a versão nova não vir as mesmas horas, fica a anterior", async () => {
    const p = await installed({
      check: async (_v, folder) => ({ ...(await sumOf(folder)), minutes: 79 }),
    });
    expect(await p.go()).toMatchObject({ end: "kept", different: false, aside: null });
    expect(p.calls).toEqual(["stop", "stop", "start v1"]);
    expect(await p.now()).toBe(p.before);
  });

  it("horas registadas durante uma atualização que falha não são retiradas", async () => {
    const p: Installed = await installed({
      start: badStart(
        () => p,
        () => p.store.run(hours(p.id, "11:00", "11:30")),
      ),
    });
    const outcome = await p.go();
    // It says that they are not the same as before, and where those are.
    expect(outcome).toMatchObject({ end: "kept", different: true, aside: null });
    expect(await readFile((outcome as { copy: string }).copy, "utf8")).toBe(p.before);
    expect(await p.active()).toBe("v1");
    expect(await sumOf(p.data)).toMatchObject({ entries: 2, minutes: 110 });
  });

  it("horas escritas num formato que a versão anterior não lê ficam guardadas à parte", async () => {
    const newer = '{"app":"open-timelogger","format":2,"hours":"formato novo"}';
    const p: Installed = await installed({
      start: badStart(
        () => p,
        () => writeFile(p.file, newer),
      ),
    });
    const outcome = await p.go();
    expect(outcome.end).toBe("kept");
    expect(await p.now()).toBe(p.before);
    expect(await readFile((outcome as { aside: string }).aside, "utf8")).toBe(newer);
  });

  it("se a versão nova ficar presa e não se deixar parar, o atalho volta à anterior", async () => {
    let stops = 0;
    const p = await installed({
      start: async () => null,
      stop: async () => {
        if (stops++ > 0) throw new Error("preso");
      },
    });
    expect(await p.go()).toMatchObject({ end: "stopped", different: false, aside: null });
    expect(await p.active()).toBe("v1");
    expect(await p.now()).toBe(p.before);
  });

  it("se não houver espaço para a cópia, volta a abrir a versão anterior", async () => {
    const p = await installed();
    // A file where the folder of the copies would be: nothing can be written there.
    await writeFile(path.join(p.data, "before-update"), "");
    expect(await p.go()).toMatchObject({ end: "kept", different: false, aside: null });
    expect(p.calls).toEqual(["stop", "stop", "start v1"]);
    expect(await p.now()).toBe(p.before);
  });

  it("com as horas estragadas, não atualiza nem mexe nelas", async () => {
    const p = await installed();
    await writeFile(p.file, "estragado");
    // There was nothing good to copy, and it does not say that there is a copy.
    expect(await p.go()).toMatchObject({ end: "stopped", copy: null });
    expect(await p.active()).toBe("v1");
    expect(await p.now()).toBe("estragado");
  });

  it("se não conseguir descarregar ou construir, nem chega a parar o programa", async () => {
    const p = await installed({ build: () => Promise.reject(new Error("sem internet")) });
    await expect(p.go()).rejects.toThrow("sem internet");
    expect(p.calls).toEqual([]);
    expect(await p.active()).toBe("v1");
  });

  it("sem versão nova, só garante que o programa está aberto", async () => {
    const p = await installed({ build: async () => ({ version: "v1", folder: "" }) });
    expect(await p.go()).toEqual({ end: "same" });
    expect(p.calls).toEqual(["start v1"]);
  });
});

describe("enquanto se atualiza", () => {
  it("uma segunda atualização é recusada, e depois de acabar já pode haver outra", async () => {
    const p = await installed();
    const lock = await lockUpdate(p.root);
    await expect(p.go()).rejects.toThrow("another update is running");
    expect(p.calls).toEqual([]);
    await lock.release();
    expect((await p.go()).end).toBe("updated");
    expect(await readdir(p.data)).not.toContain("update.lock");
  });

  it("o atalho abre durante a construção e espera durante a troca", async () => {
    const p = await place();
    const lock = await lockUpdate(p.root);
    expect(await mustWait(p.root)).toBe(false);
    await lock.switching();
    expect(await mustWait(p.root)).toBe(true);
    // The program started by the update itself has its number.
    vi.stubEnv(PASS, String(process.pid));
    expect(await mustWait(p.root)).toBe(false);
    vi.unstubAllEnvs();
    await lock.release();
    expect(await mustWait(p.root)).toBe(false);
  });

  it("uma atualização interrompida não deixa o atalho bloqueado", async () => {
    const p = await place();
    const { pid } = spawnSync(process.execPath, ["-e", ""]);
    const left = JSON.stringify({ pid, at: Date.now(), switching: true });
    await writeFile(path.join(p.data, "update.lock"), left);
    expect(await mustWait(p.root)).toBe(false);
    await (await lockUpdate(p.root)).release();
  });
});

describe("a pasta das cópias", () => {
  it("não pode ficar no disco das horas, mesmo que o endereço da NAS perca uma barra", () => {
    const home = "C:\\Users\\me\\open-timelogger";
    const same = (folder: string) => sameDisk(folder, home, path.win32);
    expect(same("c:\\copias")).toBe(true);
    // Without a disk, it is a folder of the current one.
    const current = path.win32.parse(path.win32.resolve("\\")).root;
    expect(sameDisk("\\nas\\copias", `${current}horas`, path.win32)).toBe(true);
    expect(same("\\\\nas\\pasta\\copias")).toBe(false);
    expect(same("Z:\\copias")).toBe(false);
  });
});
