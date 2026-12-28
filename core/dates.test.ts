import { describe, expect, it } from "vitest";
import { instantOf, isDay, local, monthDay, startOfDay, startOfWeek, isTimeZone } from "./dates";
import { splitByDay } from "./engine";
import { minutesOf } from "./money";

const LISBON = "Europe/Lisbon";

describe("dias e fusos", () => {
  it("aceita só dias que existem", () => {
    expect(isDay("2028-02-29")).toBe(true);
    for (const bad of ["2026-02-29", "2026-13-01", "26-1-1", "", "2026-12-22T00:00"]) {
      expect(isDay(bad), bad).toBe(false);
    }
  });

  it("a semana começa à segunda, também na passagem de ano", () => {
    expect(startOfWeek("2027-01-01")).toBe("2026-12-28");
    expect(startOfWeek("2026-12-28")).toBe("2026-12-28");
    expect(startOfWeek("2026-12-27")).toBe("2026-12-21");
  });

  it("o dia 31 passa para o último dia dos meses curtos", () => {
    expect(monthDay("2027-01-31", 1, 31)).toBe("2027-02-28");
    expect(monthDay("2028-01-31", 1, 31)).toBe("2028-02-29");
    expect(monthDay("2026-12-15", 1, 15)).toBe("2027-01-15");
  });

  it("numa noite de verão, 00:30 em Lisboa é do dia seguinte ao do servidor", () => {
    expect(local("2026-07-10T23:30:00Z", LISBON)).toMatchObject({
      day: "2026-07-11",
      time: "00:30",
    });
  });

  it("a hora que não existe é recusada e a que se repete é a primeira", () => {
    expect(instantOf("2026-03-29", "01:30", LISBON)).toBeNull();
    expect(instantOf("2026-10-25", "01:30", LISBON)).toBe("2026-10-25T00:30:00.000Z");
    expect(instantOf("2026-10-25", "02:00", LISBON)).toBe("2026-10-25T02:00:00.000Z");
  });

  it("onde a mudança de hora é à meia-noite, o dia começa à uma", () => {
    // Beirut, 2026-03-29: 00:00 → 01:00.
    const start = startOfDay("2026-03-29", "Asia/Beirut");
    expect(local(start, "Asia/Beirut")).toMatchObject({ day: "2026-03-29", time: "01:00" });
  });

  it("os dias da mudança de hora têm 23 e 25 horas", () => {
    const length = (day: string, next: string) =>
      minutesOf({ startedAt: startOfDay(day, LISBON), endedAt: startOfDay(next, LISBON) }) / 60;
    expect(length("2026-03-29", "2026-03-30")).toBe(23);
    expect(length("2026-10-25", "2026-10-26")).toBe(25);
  });

  it("um intervalo longo é cortado em cada meia-noite, sem perder nem repetir tempo", () => {
    const parts = splitByDay("2026-10-24T21:15:30.500Z", "2026-10-26T08:00:00.000Z", LISBON);
    expect(parts.map((p) => p.day)).toEqual(["2026-10-24", "2026-10-25", "2026-10-26"]);
    expect(parts[1]!.startedAt).toBe(parts[0]!.endedAt);
    expect(parts[2]!.startedAt).toBe(parts[1]!.endedAt);
    expect(minutesOf(parts[1]!)).toBe(25 * 60);
  });

  it("acabar exatamente à meia-noite fica no dia que acabou", () => {
    const parts = splitByDay("2026-12-20T22:00:00.000Z", "2026-12-21T00:00:00.000Z", LISBON);
    expect(parts).toEqual([
      {
        day: "2026-12-20",
        startedAt: "2026-12-20T22:00:00.000Z",
        endedAt: "2026-12-21T00:00:00.000Z",
      },
    ]);
  });
});

it("só aceita fusos pelo nome: a base lê «+05:00» ao contrário", () => {
  expect(["Europe/Lisbon", "UTC", "+05:00", "05:00", "Nowhere/City"].map(isTimeZone)).toEqual([
    true,
    true,
    false,
    false,
    false,
  ]);
});
