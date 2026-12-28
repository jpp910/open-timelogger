import { describe, expect, it } from "vitest";
import { minutesOf, centsOf, totals } from "./money";
import { entry, period, project, world } from "./test-helpers";
import type { Entry } from "./types";
import { projectSummary } from "./views";

// Six cases worked out apart from this code, only from docs/RULES.md. If one fails, it is the code
// that is wrong, not the number. Values in cents.

const sum = (entries: Entry[]) => {
  const { minutes, cents } = totals(entries);
  return { minutes, cents };
};
const each = (entries: Entry[]) => entries.map((e) => [e.day, minutesOf(e), centsOf(e)]);
const summary = (w: ReturnType<typeof world>) =>
  projectSummary("p1", w.state.periods, w.state.entries);
const log = (day: string, start: string, end: string, billable = true) =>
  ({ type: "entry.create", projectId: "p1", description: "", billable, day, start, end }) as const;

describe("contas de referência", () => {
  it("1. arredonda cada registo ao cêntimo e soma os valores já arredondados", () => {
    const at = (id: string, from: string, to: string) =>
      entry(id, "2026-12-01", 0, 45.3, {
        startedAt: `2026-12-01T${from}.000Z`,
        endedAt: `2026-12-01T${to}.000Z`,
      });
    const entries = [
      at("a", "09:00:00", "10:20:00"),
      at("b", "11:00:00", "11:25:00"),
      at("c", "14:00:00", "16:07:50"),
    ];
    expect(entries.map(minutesOf)).toEqual([80, 25, 127]);
    expect(entries.map(centsOf)).toEqual([6040, 1888, 9589]);
    expect(sum(entries)).toEqual({ minutes: 232, cents: 17_517 });
  });

  it("2. mudar o preço do período de 45 para 48 €/h muda o total de 251,25 para 268,00 €", () => {
    const w = world({
      projects: [project()],
      periods: [period("a", "2026-11-21", "2026-12-20", 45)],
      entries: [
        entry("1", "2026-11-23", 190, 45),
        entry("2", "2026-12-01", 50, 45),
        entry("3", "2026-12-18", 95, 45),
      ],
    });
    expect(sum(w.state.entries)).toEqual({ minutes: 335, cents: 25_125 });
    const { effect } = w.do({
      type: "period.update",
      id: "a",
      start: "2026-11-21",
      end: "2026-12-20",
      rateCents: 4800,
      plannedMinutes: null,
      adjustNeighbours: false,
    });
    expect(w.state.entries.map(centsOf)).toEqual([15_200, 4000, 7600]);
    expect(sum(w.state.entries)).toEqual({ minutes: 335, cents: 26_800 });
    expect(effect!.projectCents).toEqual({ before: 25_125, after: 26_800 });
  });

  it("3. alongar um período sobre o seguinte muda o total de 571,25 para 535,00 €", () => {
    const w = world({
      projects: [project()],
      periods: [
        period("a", "2026-10-21", "2026-11-20", 40),
        period("b", "2026-11-21", "2026-12-20", 45),
      ],
      entries: [
        entry("1", "2026-11-18", 120, 40),
        entry("2", "2026-11-20", 90, 40),
        entry("3", "2026-11-21", 180, 45),
        entry("4", "2026-11-22", 255, 45),
        entry("5", "2026-12-10", 140, 45),
      ],
    });
    expect(summary(w).periods).toMatchObject([
      { minutes: 210, cents: 14_000 },
      { minutes: 575, cents: 43_125 },
    ]);
    w.do({
      type: "period.update",
      id: "a",
      start: "2026-10-21",
      end: "2026-11-22",
      rateCents: 4000,
      plannedMinutes: null,
      adjustNeighbours: true,
    });
    expect(w.state.periods.find((p) => p.id === "b")!.start).toBe("2026-11-23");
    expect(summary(w).periods).toMatchObject([
      { minutes: 645, cents: 43_000 },
      { minutes: 140, cents: 10_500 },
    ]);
    expect(summary(w).total).toMatchObject({ minutes: 785, cents: 53_500 });
  });

  it("4. o cronómetro que passa a meia-noite entre dois períodos usa o preço de cada dia", () => {
    const w = world({
      projects: [project()],
      periods: [
        period("a", "2026-11-21", "2026-12-20", 45),
        period("b", "2026-12-21", "2027-01-20", 48),
      ],
    });
    w.now = "2026-12-20T22:40:00.000Z";
    w.do({ type: "timer.start", projectId: "p1", description: "", billable: true });
    w.now = "2026-12-21T01:25:00.000Z";
    w.do({ type: "timer.stop", startedAt: "2026-12-20T22:40:00.000Z" });
    expect(each(w.state.entries)).toEqual([
      ["2026-12-20", 80, 6000],
      ["2026-12-21", 85, 6800],
    ]);
    expect(sum(w.state.entries)).toEqual({ minutes: 165, cents: 12_800 });
  });

  it("5. nas noites em que a hora muda, conta o tempo que passou mesmo", () => {
    const w = world({
      projects: [project()],
      periods: [period("a", "2026-01-01", "2026-12-31", 42)],
    });
    // 23:30 in summer time to 03:10 in winter time.
    w.now = "2026-10-24T22:30:00.000Z";
    w.do({ type: "timer.start", projectId: "p1", description: "", billable: true });
    w.now = "2026-10-25T03:10:00.000Z";
    w.do({ type: "timer.stop", startedAt: "2026-10-24T22:30:00.000Z" });
    expect(each(w.state.entries)).toEqual([
      ["2026-10-24", 30, 2100],
      ["2026-10-25", 250, 17_500],
    ]);
    w.do(log("2026-03-29", "00:30", "03:00"));
    expect(each(w.state.entries.filter((e) => e.day === "2026-03-29"))).toEqual([
      ["2026-03-29", 90, 6300],
    ]);
  });

  it("6. horas fora de período e não faturáveis contam onde devem e só aí", () => {
    const w = world({
      projects: [project()],
      periods: [
        period("a", "2026-10-01", "2026-10-31", 50),
        period("b", "2026-11-16", "2026-12-15", 55),
      ],
    });
    w.do(log("2026-09-20", "09:00", "09:20"));
    w.do(log("2026-11-05", "09:00", "10:07"));
    w.do(log("2026-11-20", "09:00", "10:07"));
    w.do(log("2026-11-21", "09:00", "11:00", false));
    const { entries } = w.state;
    expect(entries.map((e) => e.rateCents)).toEqual([5000, 5000, 5500, 5500]);
    expect(entries.map(centsOf)).toEqual([1667, 5583, 6142, 0]);
    expect(totals(entries.filter((e) => e.day.startsWith("2026-11")))).toMatchObject({
      minutes: 254,
      billableMinutes: 134,
      cents: 11_725,
    });
    const { periods, outside, total } = summary(w);
    expect(periods[1]).toMatchObject({ minutes: 187, billableMinutes: 67, cents: 6142 });
    expect(outside).toMatchObject({ minutes: 87, cents: 7250 });
    expect(total).toMatchObject({ minutes: 274, billableMinutes: 154, cents: 13_392 });
  });
});
