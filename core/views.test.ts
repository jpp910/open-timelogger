import { describe, expect, it } from "vitest";
import { periodCsv, textCell } from "./csv";
import { addDays } from "./dates";
import { centsFor, centsOf, minutesOf, totals } from "./money";
import { byProject, byTime, dayBars, daysWorked, hourBars, projectSummary, rangeOf } from "./views";
import { entry, period, project, world } from "./test-helpers";
import type { Entry } from "./types";

describe("contas", () => {
  it("as horas mostram-se em minutos inteiros, e o valor usa horas com duas casas", () => {
    expect(minutesOf({ startedAt: "2026-12-22T09:00:30Z", endedAt: "2026-12-22T09:59:29Z" })).toBe(
      58,
    );
    expect(centsFor(60, 4500)).toBe(90); // 0,0166… h → 0,02 h
    expect(centsFor(600, 4525)).toBe(769); // 0,17 h → 7,6925
    expect(centsFor(360, 4505)).toBe(451); // 4,505 arredonda para cima
    expect(centsFor(0, 4500)).toBe(0);
  });

  /** An entry that lasts these seconds. */
  const lasting = (id: string, day: string, seconds: number, values: Partial<Entry> = {}) => {
    const start = Date.parse(`${day}T09:00:00Z`);
    return entry(id, day, 0, 50, {
      startedAt: new Date(start).toISOString(),
      endedAt: new Date(start + seconds * 1000).toISOString(),
      ...values,
    });
  };

  // 1:00:20,5 + 1:00:20,5 + 1:00:13,5. With whole minutes it would be 150,00 €; with thousandths of
  // a second, or rounding each entry, 151,00 €.
  const three = [3620.5, 3620.5, 3613.5].map((s, i) => lasting(`e${i}`, "2026-12-01", s));

  it("soma os segundos, arredonda as horas a duas casas e só depois multiplica", () => {
    expect(totals(three)).toEqual({
      entries: 3,
      seconds: 10_853,
      billableSeconds: 10_853,
      minutes: 180,
      billableMinutes: 180,
      hundredths: 301,
      cents: 15_050,
    });
    expect(three.reduce((sum, e) => sum + centsOf(e), 0)).toBe(15_100);
  });

  it("meia centésima de hora arredonda para cima", () => {
    expect(centsFor(17, 5000)).toBe(0);
    expect(centsFor(18, 5000)).toBe(50);
  });

  it("cada preço e cada projeto fazem a sua conta", () => {
    // 1:00:18 is 1,005 h, which goes up to 1,01 h; twice, together, it is 2,01 h.
    const day = "2026-12-01";
    const one = lasting("a", day, 3618);
    expect(totals([one, lasting("b", day, 3618)]).cents).toBe(10_050);
    expect(totals([one, lasting("b", day, 3618, { rateCents: 6000 })]).cents).toBe(5050 + 6060);
    const two = [one, lasting("b", day, 3618, { projectId: "p2" })];
    expect(totals(two)).toMatchObject({ hundredths: 202, cents: 10_100 });
    expect(byProject(two).map((s) => s.cents)).toEqual([5050, 5050]);
  });

  it("um registo com menos de um minuto conta como faturável", () => {
    const [share] = byProject([lasting("a", "2026-12-01", 40)]);
    expect(share).toMatchObject({ minutes: 0, billableMinutes: 0, billableSeconds: 40, cents: 50 });
  });

  it("horas não faturáveis contam no tempo e não no valor", () => {
    const free = lasting("x", "2026-12-01", 3630, { billable: false });
    expect(totals([...three, free])).toMatchObject({
      seconds: 14_483,
      billableSeconds: 10_853,
      hundredths: 301,
      cents: 15_050,
    });
  });

  it("o total do projeto é a soma dos períodos e do que está fora deles", () => {
    const list = [
      lasting("a", "2026-11-10", 3618),
      lasting("b", "2026-12-10", 3618),
      lasting("c", "2026-10-10", 3618),
    ];
    const periods = [
      period("a", "2026-11-01", "2026-11-30", 50),
      period("b", "2026-12-01", "2026-12-31", 50),
    ];
    const { total } = projectSummary("p1", periods, list);
    expect(total).toMatchObject({ entries: 3, seconds: 10_854, hundredths: 303, cents: 15_150 });
    // All in the same view, they are rounded together.
    expect(totals(list)).toMatchObject({ hundredths: 302, cents: 15_100 });
  });

  it("mudar um período mostra antes o mesmo total que o projeto tem depois", () => {
    const w = world({
      projects: [project()],
      periods: [
        period("a", "2026-11-01", "2026-11-30", 50),
        period("b", "2026-12-01", "2026-12-20", 50),
      ],
      entries: [lasting("1", "2026-11-10", 3618), lasting("2", "2026-12-10", 3618)],
    });
    const of = () => projectSummary("p1", w.state.periods, w.state.entries).total.cents;
    const before = of();
    const { effect } = w.do({
      type: "period.update",
      id: "b",
      start: "2026-12-01",
      end: "2026-12-20",
      rateCents: 6000,
      plannedMinutes: null,
      adjustNeighbours: false,
    });
    expect([before, of()]).toEqual([10_100, 5050 + 6060]);
    expect(effect!.projectCents).toEqual({ before, after: of() });
  });

  it("um registo que atravessa a hora certa põe os segundos em cada barra", () => {
    const e = entry("a", "2026-12-01", 0, 50, {
      startedAt: "2026-12-01T09:59:40.000Z",
      endedAt: "2026-12-01T10:00:20.000Z",
    });
    const bars = hourBars([e], ["p1"]).filter((b) => b.seconds);
    expect(bars.map((b) => [b.key, b.seconds])).toEqual([
      ["09", 20],
      ["10", 20],
    ]);
  });
});

/** Many entries with odd lengths and prices, always the same (no chance involved). */
function many(): Entry[] {
  let seed = 7;
  const next = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
  return Array.from({ length: 400 }, (_, i) => {
    const day = addDays("2026-11-01", next(60));
    const start = Date.parse(`${day}T00:00:00Z`) + next(20 * 3600) * 1000;
    return entry(`e${i}`, day, 0, 0, {
      projectId: `p${1 + next(3)}`,
      billable: next(4) > 0,
      rateCents: 3000 + next(4000),
      startedAt: new Date(start).toISOString(),
      endedAt: new Date(start + (1 + next(3 * 3600)) * 1000).toISOString(),
    });
  });
}

describe("as vistas dizem todas o mesmo", () => {
  const entries = many();
  const all = totals(entries);
  const order = ["p1", "p2", "p3"];
  const sum = (list: { seconds: number }[]) => list.reduce((s, x) => s + x.seconds, 0);

  it("as barras dos dias, das horas e a lista por projeto somam o total", () => {
    expect(sum(dayBars(entries, "2026-11-01", "2026-12-31", order))).toBe(all.seconds);
    expect(sum(hourBars(entries, order))).toBe(all.seconds);
    const shares = byProject(entries);
    expect(sum(shares)).toBe(all.seconds);
    expect(shares.reduce((s, x) => s + x.cents, 0)).toBe(all.cents);
  });

  it("os períodos e as horas fora deles somam o total do projeto", () => {
    const periods = [
      period("a", "2026-11-05", "2026-11-20", 40),
      period("b", "2026-12-01", "2026-12-10", 45),
    ];
    const s = projectSummary("p1", periods, entries);
    const parts = [...s.periods, s.outside];
    expect(sum(parts)).toBe(s.total.seconds);
    expect(parts.reduce((n, x) => n + x.cents, 0)).toBe(s.total.cents);
    expect(s.outside.entries).toBeGreaterThan(0);
  });

  it("o total do CSV é o do ecrã, os segundos somam e uma nota explica o resto", () => {
    const own = entries.filter((e) => e.projectId === "p1" && e.day <= "2026-11-30");
    const { text } = periodCsv(project(), period("a", "2026-11-01", "2026-11-30", 40), own, "pt");
    const rows = text
      .trim()
      .split("\r\n")
      .slice(1)
      .map((l) => l.split(";"));
    const [total, note] = rows.splice(-2) as [string[], string[]];
    expect(note).toHaveLength(1);
    expect(note[0]).toContain("Somar as linhas pode dar uma pequena diferença");
    expect(rows).toHaveLength(own.length);
    const cents = (v: string) => Number(v.replace(",", ""));
    expect(rows.reduce((s, r) => s + Number(r[7]), 0)).toBe(totals(own).seconds);
    expect(rows.map((r) => cents(r[10]!))).toEqual(own.sort(byTime).map(centsOf));
    const { seconds, billableSeconds, hundredths } = totals(own);
    const free = Math.round((seconds - billableSeconds) / 36);
    expect([Number(total[7]), cents(total[8]!)]).toEqual([seconds, hundredths + free]);
    expect(cents(total[10]!)).toBe(totals(own).cents);
  });
});

describe("vistas", () => {
  it("dia, semana e mês têm os dias certos", () => {
    expect(rangeOf("day", "2026-12-22")).toEqual({ from: "2026-12-22", to: "2026-12-22" });
    expect(rangeOf("week", "2027-01-01")).toEqual({ from: "2026-12-28", to: "2027-01-03" });
    expect(rangeOf("month", "2028-02-10")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });

  it("na noite da mudança para a hora de inverno, a hora repetida fica na mesma barra", () => {
    const e = entry("a", "2026-10-25", 0, 45, {
      startedAt: "2026-10-25T00:00:00.000Z",
      endedAt: "2026-10-25T02:00:00.000Z",
    });
    expect(
      hourBars([e], ["p1"])
        .filter((b) => b.seconds)
        .map((b) => [b.key, b.seconds]),
    ).toEqual([["01", 7200]]);
  });

  it("os dias vazios também aparecem e contam-se só os dias com horas", () => {
    const list = [
      entry("a", "2026-12-21", 60, 45),
      entry("b", "2026-12-21", 30, 45),
      entry("c", "2026-12-23", 5, 45),
    ];
    expect(dayBars(list, "2026-12-21", "2026-12-27", ["p1"]).map((b) => b.seconds)).toEqual([
      5400, 0, 300, 0, 0, 0, 0,
    ]);
    expect(daysWorked(list)).toBe(2);
  });
});

describe("CSV", () => {
  it("texto que parece uma fórmula fica como texto", () => {
    for (const bad of ["=1+1", "+351", "-2", "@SUM(A1)", " =1"])
      expect(textCell(bad)).toBe(`'${bad}`);
    expect(textCell('a;b "c"')).toBe('"a;b ""c"""');
    expect(textCell("Cálculo - fase 2")).toBe("Cálculo - fase 2");
  });

  it("o nome do ficheiro não leva barras nem espaços", () => {
    const csv = periodCsv(
      project({ code: "../a b" }),
      period("a", "2026-11-01", "2026-11-30", 40),
      [],
      "en",
    );
    expect(csv.filename).toBe("-a-b_2026-11-01_2026-11-30.csv");
  });
});
