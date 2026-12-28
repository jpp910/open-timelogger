import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { totals } from "@/core/money";
import { fromText, previousOf, writeState } from "./state-file";
import { createHours, openStore } from "./store";
import { hours, NOW, place, project } from "./test-helpers";

const disk = vi.hoisted(() => ({ failRename: false }));
vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof import("node:fs/promises")>();
  return {
    ...real,
    rename: async (from: string, to: string) => {
      if (disk.failRename && to.endsWith("hours.json")) throw new Error("no power");
      return real.rename(from, to);
    },
  };
});

describe("o ficheiro das horas", () => {
  it("o que se guarda está lá quando se abre outra vez", async () => {
    const { store, data, now } = await place();
    await store.run(project("A"));
    const id = (await store.read()).state.projects[0]!.id;
    expect(await store.run(hours(id, "09:00", "10:20"))).toEqual({ ok: true });
    const { state } = await openStore(data, now).read();
    expect(totals(state.entries)).toMatchObject({ minutes: 80, cents: 6052 });
  });

  it("se a gravação falhar a meio, as horas anteriores ficam intactas", async () => {
    const { store, file } = await place();
    await store.run(project("A"));
    const before = await readFile(file, "utf8");
    disk.failRename = true;
    await expect(store.run(project("B"))).rejects.toThrow("no power");
    disk.failRename = false;
    expect(await readFile(file, "utf8")).toBe(before);
    // And the next one is saved as if nothing had happened.
    await store.run(project("C"));
    expect((await store.read()).state.projects.map((p) => p.code)).toEqual(["A", "C"]);
    expect(fromText(await readFile(previousOf(file), "utf8")).state.projects).toHaveLength(1);
  });

  it("um ficheiro estragado nunca é trocado por outro", async () => {
    const { store, file } = await place();
    await store.run(project("A"));
    const whole = await readFile(file, "utf8");
    for (const broken of [whole.replace("4550", "9550"), whole.slice(0, -40), "", "null"]) {
      await writeFile(file, broken);
      await expect(store.run(project("B"))).rejects.toMatchObject({ problem: "damaged" });
      await expect(store.answer({ type: "base" })).rejects.toMatchObject({ problem: "damaged" });
      expect(await readFile(file, "utf8")).toBe(broken);
    }
  });

  it("se o ficheiro desaparecer, avisa em vez de começar do zero", async () => {
    const { store, file } = await place();
    await rm(file);
    await expect(store.answer({ type: "base" })).rejects.toMatchObject({ problem: "missing" });
    await expect(store.run(project("A"))).rejects.toMatchObject({ problem: "missing" });
    await expect(readFile(file)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("instalar outra vez nunca apaga as horas que lá estão", async () => {
    const { store, data } = await place();
    await store.run(project("A"));
    await expect(createHours(data, "Europe/Lisbon")).rejects.toMatchObject({ code: "EEXIST" });
    expect((await store.read()).state.projects).toHaveLength(1);
  });

  it("vinte pedidos ao mesmo tempo ficam todos guardados", async () => {
    const { store } = await place();
    await Promise.all(Array.from({ length: 20 }, (_, i) => store.run(project(`P${i}`))));
    expect((await store.read()).state.projects).toHaveLength(20);
  });

  it("um formato mais novo do que o programa não é aberto nem alterado", async () => {
    const { store, file } = await place();
    const newer = (await readFile(file, "utf8")).replace('"format": 1', '"format": 2');
    await writeFile(file, newer);
    await expect(store.run(project("A"))).rejects.toMatchObject({ problem: "newer" });
    expect(await readFile(file, "utf8")).toBe(newer);
  });

  it("um pedido recusado ou só para ver não altera nada", async () => {
    const { store, file } = await place();
    const before = await readFile(file, "utf8");
    await store.run(project("A"), true);
    expect(await store.run(hours("nenhum", "09:00", "10:00"))).toMatchObject({ ok: false });
    expect(await readFile(file, "utf8")).toBe(before);
  });

  it("textos com acentos, aspas e emojis voltam iguais", async () => {
    const { store, data, file } = await place();
    await store.run({ ...project("Ç"), name: 'Fundação "Ré" 🏗️ \u2028' } as never);
    const { state } = await store.read();
    await writeState(file, state, NOW);
    expect((await openStore(data).read()).state).toEqual(state);
    expect(state.projects[0]!.name).toContain("🏗️");
    expect(path.basename(previousOf(file))).toBe("hours.previous.json");
  });
});
