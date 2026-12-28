import { describe, expect, it } from "vitest";
import { clockOffset } from "./clock";

describe("a hora do servidor, vista deste computador", () => {
  it("uma resposta lenta não estraga uma medida boa", () => {
    // Same clocks. The first answer took 100 ms; the second was written at once and took 5 s.
    const known = clockOffset(null, { asked: 1_000, answered: 1_100, server: 1_050 });
    expect(known).toBe(0);
    expect(clockOffset(known, { asked: 10_000, answered: 15_000, server: 10_010 })).toBe(0);
  });

  it("se o relógio do computador for acertado, a diferença acompanha", () => {
    expect(clockOffset(0, { asked: 10_000, answered: 10_100, server: 310_050 })).toBe(299_950);
    expect(clockOffset(0, { asked: 310_000, answered: 310_100, server: 10_050 })).toBe(-299_950);
  });

  it("acertado a meio do pedido, não inventa um intervalo", () => {
    expect(clockOffset(0, { asked: 10_000, answered: 5_000, server: 10_000 })).toBe(2_500);
  });
});
