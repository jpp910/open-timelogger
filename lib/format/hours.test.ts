import { describe, expect, it } from "vitest";
import { clock, dayText, decimalHours, duration, euros, parseNumber, shortDuration } from "./hours";

const plain = (s: string) => s.replace(/\s/g, " ");

describe("como se escrevem horas, dinheiro e dias", () => {
  it("horas", () => {
    expect([duration(90), duration(5), shortDuration(90), shortDuration(120)]).toEqual([
      "1h 30m",
      "0h 05m",
      "1h30",
      "2h",
    ]);
    expect(clock(36_125)).toBe("10:02:05");
    expect([decimalHours(1234, "pt"), decimalHours(1234, "en")]).toEqual(["12,34 h", "12.34 h"]);
  });

  it("dinheiro", () => {
    expect(plain(euros(568_800, "pt"))).toBe("5 688,00 €");
    expect(plain(euros(568_800, "en"))).toBe("€5,688.00");
  });

  it("dias", () => {
    expect(dayText("2026-12-22", "short", "pt")).toBe("22 dez");
    expect(dayText("2026-12-22", "withYear", "pt")).toBe("22 dez 2026");
    expect(dayText("2026-12-22", "long", "pt")).toBe("Terça-feira, 22 de dezembro");
    expect(dayText("2026-12-22", "month", "pt")).toBe("Dezembro de 2026");
    expect(dayText("2026-12-22", "short", "en")).toBe("Dec 22");
  });

  it("aceita vírgula ou ponto e recusa o que não é um número", () => {
    expect([parseNumber("45"), parseNumber("45,5"), parseNumber("1 234.50 €")]).toEqual([
      45, 45.5, 1234.5,
    ]);
    for (const bad of ["", "abc", "-5", "1,2,3", "1e5", "."])
      expect(parseNumber(bad), bad).toBeNull();
  });
});

it("um preço que tanto pode ser mil como um e pouco é recusado", () => {
  expect(["1.234", "1,234", "45,5", "45.50", "1 234,5"].map(parseNumber)).toEqual([
    null,
    null,
    45.5,
    45.5,
    1234.5,
  ]);
});
