import { describe, expect, it } from "vitest";
import { browserApi } from "./browser-api";

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}
const open = (storage: ReturnType<typeof memory> | null, now = "2026-12-22T12:00:00Z") =>
  browserApi({
    storage,
    timeZone: "Europe/Lisbon",
    language: () => "pt",
    now: () => new Date(now),
  });
const start = (projectId: string) =>
  ({ type: "timer.start", projectId, description: "Minha", billable: true }) as const;

describe("demo no browser", () => {
  it("o que o visitante faz fica guardado e outro separador vê", async () => {
    const storage = memory();
    const demo = open(storage);
    expect(await demo.api.run(start(demo.base().projects[0]!.id))).toEqual({ ok: true });
    expect(open(storage, "2027-01-03T12:00:00Z").base().timer?.description).toBe("Minha");
  });

  it("repor os exemplos apaga o que o visitante fez", async () => {
    const demo = open(memory());
    await demo.api.run(start(demo.base().projects[0]!.id));
    demo.reset();
    expect(demo.base().timer).toBeNull();
    expect(demo.base().projects).toHaveLength(3);
  });

  it("sem mexer, os exemplos acompanham o calendário", async () => {
    const storage = memory();
    open(storage).base();
    const later = open(storage, "2027-03-10T12:00:00Z");
    const week = { type: "entries", from: "2027-03-01", to: "2027-03-09" } as const;
    expect((await later.api.query(week)).length).toBeGreaterThan(5);
  });

  it("com a memória do browser bloqueada ou estragada, funciona na mesma", async () => {
    const demo = open(null);
    await demo.api.run(start(demo.base().projects[0]!.id));
    expect(demo.base().timer).not.toBeNull();
    const broken = memory();
    broken.setItem("time-logger-demo", '{"version":1,"changed":true}');
    expect(open(broken).base().projects).toHaveLength(3);
    broken.setItem("time-logger-demo", "{");
    expect(open(broken).base().projects).toHaveLength(3);
  });

  it("ver antes de gravar não altera nada", async () => {
    const demo = open(memory());
    const before = JSON.stringify(demo.base().periods);
    const period = demo
      .base()
      .periods.filter((p) => !p.invoiced)
      .at(-1)!;
    const { id, start: from, end, plannedMinutes } = period;
    const update = { id, start: from, end, plannedMinutes, rateCents: 9900 };
    const command = { type: "period.update", ...update, adjustNeighbours: false } as const;
    expect(await demo.api.run(command, true)).toMatchObject({ ok: true });
    expect(JSON.stringify(demo.base().periods)).toBe(before);
  });
});
