import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { totals } from "@/core/money";
import { copyTo, startBackups, type Backups } from "./backup";
import { restore } from "./restore";
import { openStore } from "./store";
import { hours, place, project } from "./test-helpers";

let running: Backups | undefined;
afterEach(() => running?.stop());
vi.spyOn(console, "error").mockImplementation(() => undefined);

async function start(p: Awaited<ReturnType<typeof place>>, folder: string | null = p.nas) {
  let time = Date.parse("2026-12-22T12:00:00.000Z");
  const now = () => new Date((time += 1000));
  running = startBackups({ store: p.store, dataFolder: p.data, folder, now });
  await running.run();
  return running;
}

describe("as cópias na NAS", () => {
  it("faz uma ao abrir, outra depois de cada mudança, e nenhuma se nada mudou", async () => {
    const p = await place();
    const backups = await start(p);
    expect(await readdir(p.nas)).toHaveLength(1);
    await backups.run();
    expect(await readdir(p.nas)).toHaveLength(1);
    await p.store.run(project("A"));
    await backups.run();
    expect(await readdir(p.nas)).toHaveLength(2);
    expect(backups.status()).toMatchObject({ state: "ok" });
  });

  it("um ficheiro estragado não chega à NAS, e a app avisa", async () => {
    const p = await place();
    const backups = await start(p);
    const names = await readdir(p.nas);
    await writeFile(p.file, (await readFile(p.file, "utf8")).replace("Lisbon", "Madrid"));
    await backups.run();
    expect(await readdir(p.nas)).toEqual(names);
    expect(backups.status().state).toBe("failed");
    expect(backups.status().lastAt).not.toBeNull();
  });

  it("sem NAS a app funciona, avisa, e faz a cópia em falta quando a NAS volta", async () => {
    const p = await place();
    const backups = await start(p);
    await rename(p.nas, `${p.nas}-off`);
    await p.store.run(project("A"));
    await backups.run();
    expect(backups.status().state).toBe("unreachable");
    // Not even an empty folder is made in its place.
    await expect(readdir(p.nas)).rejects.toMatchObject({ code: "ENOENT" });
    await p.store.run(project("B"));
    await rename(`${p.nas}-off`, p.nas);
    await backups.run();
    expect(backups.status().state).toBe("ok");
    const last = (await readdir(p.nas)).sort().at(-1)!;
    expect(await readFile(path.join(p.nas, last), "utf8")).toBe(await readFile(p.file, "utf8"));
  });

  it("uma cópia nova nunca substitui outra", async () => {
    const p = await place();
    const at = new Date("2026-12-22T12:00:00.000Z");
    const file = await copyTo(p.nas, "primeira", at);
    await expect(copyTo(p.nas, "segunda", at)).rejects.toThrow();
    expect(await readFile(file, "utf8")).toBe("primeira");
    expect(await readdir(p.nas)).toHaveLength(1);
  });

  it("avisa que a NAS não responde mesmo sem haver horas novas", async () => {
    const p = await place();
    const backups = await start(p);
    await rename(p.nas, `${p.nas}-off`);
    await backups.run();
    expect(backups.status().state).toBe("unreachable");
  });

  it("se a última cópia desaparecer da NAS, ou a pasta mudar, faz outra", async () => {
    const p = await place();
    let backups = await start(p);
    await rm(path.join(p.nas, (await readdir(p.nas))[0]!));
    await backups.run();
    expect(await readdir(p.nas)).toHaveLength(1);
    backups.stop();
    const other = path.join(p.root, "nas2");
    await mkdir(other);
    backups = await start(p, other);
    expect(await readdir(other)).toHaveLength(1);
    expect(backups.status().state).toBe("ok");
  });

  it("se a nota da última cópia não se puder gravar, não faz cópias sem fim", async () => {
    const p = await place();
    // A folder with its name: it cannot be written.
    await mkdir(path.join(p.data, "last-backup.json"));
    const backups = await start(p);
    for (let i = 0; i < 3; i++) await backups.run();
    expect(await readdir(p.nas)).toHaveLength(1);
    expect(backups.status().state).toBe("ok");
  });

  it("uma NAS que não responde não prende a app, e não se junta outra cópia à presa", async () => {
    const p = await place();
    let copies = 0;
    const copy = () => (copies++, new Promise<string>(() => undefined));
    const options = { store: p.store, dataFolder: p.data, folder: p.nas, waitMs: 50 };
    running = startBackups({ ...options, copy });
    await running.run();
    expect(running.status().state).toBe("unreachable");
    expect(await p.store.run(project("A"))).toMatchObject({ ok: true });
    await running.run();
    expect(copies).toBe(1);
  });

  it("copia sozinha de tempos a tempos, e mais depressa depois de falhar", async () => {
    const p = await place();
    await rename(p.nas, `${p.nas}-off`);
    const times = { everyMs: 150, retryMs: 30 };
    const options = { store: p.store, dataFolder: p.data, folder: p.nas };
    running = startBackups({ ...options, ...times });
    await vi.waitFor(() => expect(running!.status().state).toBe("unreachable"));
    await rename(`${p.nas}-off`, p.nas);
    await vi.waitFor(async () => expect(await readdir(p.nas)).toHaveLength(1), 3000);
    await p.store.run(project("A"));
    await vi.waitFor(async () => expect(await readdir(p.nas)).toHaveLength(2), 3000);
  });

  it("sem pasta escolhida, a app diz que não há cópias", async () => {
    const backups = await start(await place(), null);
    expect(backups.status()).toEqual({ state: "off", lastAt: null });
  });
});

describe("repor uma cópia", () => {
  it("dá as mesmas horas e o mesmo valor ao cêntimo, e guarda o que lá estava", async () => {
    const p = await place();
    await p.store.run(project("A"));
    const id = (await p.store.read()).state.projects[0]!.id;
    await p.store.run(hours(id, "09:00", "10:20"));
    await p.store.run(hours(id, "11:00", "11:07"));
    const before = (await p.store.read()).state;
    await start(p);
    const [copy] = await readdir(p.nas);
    await p.store.run({ type: "entry.delete", id: before.entries[0]!.id });
    const changed = await readFile(p.file, "utf8");

    const done = await restore(path.join(p.nas, copy!), p.data);
    const { state } = await openStore(p.data).read();
    expect(state).toEqual(before);
    expect(totals(state.entries)).toMatchObject({ minutes: 87, cents: 6067 + 531 });
    expect(await readFile(done.kept!, "utf8")).toBe(changed);
  });

  it("uma cópia estragada é recusada e as horas ficam como estavam", async () => {
    const p = await place();
    const before = await readFile(p.file, "utf8");
    const bad = path.join(p.nas, "hours-x.json");
    await writeFile(bad, before.replace("Lisbon", "Madrid"));
    await expect(restore(bad, p.data)).rejects.toMatchObject({ problem: "damaged" });
    expect(await readFile(p.file, "utf8")).toBe(before);
  });

  it("também serve quando o ficheiro das horas está estragado ou desapareceu", async () => {
    const p = await place();
    await p.store.run(project("A"));
    await start(p);
    const [copy] = await readdir(p.nas);
    await writeFile(p.file, "estragado");
    const done = await restore(path.join(p.nas, copy!), p.data);
    expect(await readFile(done.kept!, "utf8")).toBe("estragado");
    const other = path.join(p.root, "new");
    await mkdir(other);
    expect((await restore(path.join(p.nas, copy!), other)).kept).toBeNull();
    expect((await openStore(other).read()).state.projects).toHaveLength(1);
  });
});
