import { describe, expect, it } from "vitest";
import { periodCsv, textCell } from "./csv";
import { addDays } from "./dates";
import { centsFor, minutesOf, totals } from "./money";
import { byProject, dayBars, daysWorked, hourBars, projectSummary, rangeOf } from "./views";
import { entry, period, project } from "./test-helpers";
import type { Entry } from "./types";

describe("contas", () => {
  it("cada registo conta em minutos inteiros e arredonda ao cêntimo", () => {
    expect(minutesOf({ startedAt: "2026-12-22T09:00:30Z", endedAt: "2026-12-22T09:59:29Z" })).toBe(
      58,
    );
    expect(centsFor(1, 4500)).toBe(75);
    expect(centsFor(10, 4525)).toBe(754); // 7,5416…
    expect(centsFor(6, 4505)).toBe(451); // 4,505 arredonda para cima
    expect(centsFor(0, 4500)).toBe(0);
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
  const sum = (list: { minutes: number }[]) => list.reduce((s, x) => s + x.minutes, 0);

  it("as barras dos dias, das horas e a lista por projeto somam o total", () => {
    expect(sum(dayBars(entries, "2026-11-01", "2026-12-31", order))).toBe(all.minutes);
    expect(sum(hourBars(entries, order))).toBe(all.minutes);
    const shares = byProject(entries);
    expect(sum(shares)).toBe(all.minutes);
    expect(shares.reduce((s, x) => s + x.cents, 0)).toBe(all.cents);
  });

  it("os períodos e as horas fora deles somam o total do projeto", () => {
    const periods = [
      period("a", "2026-11-05", "2026-11-20", 40),
      period("b", "2026-12-01", "2026-12-10", 45),
    ];
    const s = projectSummary("p1", periods, entries);
    const parts = [...s.periods, s.outside];
    expect(sum(parts)).toBe(s.total.minutes);
    expect(parts.reduce((n, x) => n + x.cents, 0)).toBe(s.total.cents);
    expect(s.outside.entries).toBeGreaterThan(0);
  });

  it("a soma do CSV é o total do ecrã, em minutos e em cêntimos", () => {
    const own = entries.filter((e) => e.projectId === "p1" && e.day <= "2026-11-30");
    const { text } = periodCsv(project(), period("a", "2026-11-01", "2026-11-30", 40), own, "pt");
    const rows = text
      .trim()
      .split("\r\n")
      .slice(1)
      .map((l) => l.split(";"));
    const total = rows.pop()!;
    expect(rows).toHaveLength(own.length);
    const cents = (v: string) => Number(v.replace(",", ""));
    expect(rows.reduce((s, r) => s + Number(r[7]), 0)).toBe(totals(own).minutes);
    expect(rows.reduce((s, r) => s + cents(r[10]!), 0)).toBe(totals(own).cents);
    expect([Number(total[7]), cents(total[10]!)]).toEqual([totals(own).minutes, totals(own).cents]);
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
        .filter((b) => b.minutes)
        .map((b) => [b.key, b.minutes]),
    ).toEqual([["01", 120]]);
  });

  it("os dias vazios também aparecem e contam-se só os dias com horas", () => {
    const list = [
      entry("a", "2026-12-21", 60, 45),
      entry("b", "2026-12-21", 30, 45),
      entry("c", "2026-12-23", 5, 45),
    ];
    expect(dayBars(list, "2026-12-21", "2026-12-27", ["p1"]).map((b) => b.minutes)).toEqual([
      90, 0, 5, 0, 0, 0, 0,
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
