import { describe, expect, it } from "vitest";
import { sampleState } from "./sample";

describe("dados de exemplo", () => {
  // Every day of a year and a bit: the demo opens on any date.
  const days = Array.from({ length: 400 }, (_, i) =>
    new Date(Date.UTC(2027, 0, 1 + i, 12)).toISOString(),
  );

  it("em qualquer dia do ano, os períodos não se sobrepõem e há um para hoje", () => {
    for (const now of days) {
      const { projects, periods } = sampleState(now, "Europe/Lisbon");
      for (const { id } of projects) {
        const own = periods.filter((p) => p.projectId === id);
        for (const p of own) {
          expect(p.start <= p.end, `${now} ${p.start}`).toBe(true);
          expect(own.filter((o) => o !== p && o.start <= p.end && p.start <= o.end)).toEqual([]);
        }
        const day = now.slice(0, 10);
        expect(
          own.some((p) => p.start <= day && day <= p.end),
          now,
        ).toBe(true);
      }
    }
    // 400 days of samples take a few seconds, more on a busy computer.
  }, 30_000);

  it("todas as horas são de dias passados e têm o preço do seu período", () => {
    for (const now of days.filter((_, i) => i % 13 === 0)) {
      const { entries, periods } = sampleState(now, "America/New_York");
      expect(entries.length).toBeGreaterThan(80);
      for (const e of entries) {
        expect(e.day < now.slice(0, 10)).toBe(true);
        expect(e.startedAt < e.endedAt).toBe(true);
        const period = periods.find(
          (p) => p.projectId === e.projectId && p.start <= e.day && e.day <= p.end,
        );
        expect(period?.rateCents ?? e.rateCents, `${now} ${e.day}`).toBe(e.rateCents);
      }
    }
  });
});
