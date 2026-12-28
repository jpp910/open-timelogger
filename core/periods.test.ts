import { describe, expect, it } from "vitest";
import type { Command } from "./commands";
import { missingPeriods, rateOn } from "./periods";
import { entry, period, project, world } from "./test-helpers";
import { otherPriced, projectSummary } from "./views";

const nov = period("nov", "2026-10-21", "2026-11-20", 40);
const dec = period("dec", "2026-11-21", "2026-12-20", 45);
const setup = (over = {}) =>
  world({
    projects: [project()],
    periods: [nov, dec],
    entries: [
      entry("a", "2026-11-18", 60, 40),
      entry("b", "2026-11-20", 90, 40),
      entry("c", "2026-11-21", 120, 45),
      entry("d", "2026-12-20", 30, 45),
    ],
    ...over,
  });
const update = (over: Partial<Extract<Command, { type: "period.update" }>> = {}): Command => ({
  type: "period.update",
  id: "dec",
  start: dec.start,
  end: dec.end,
  rateCents: dec.rateCents,
  plannedMinutes: null,
  adjustNeighbours: false,
  ...over,
});
const rates = (w: ReturnType<typeof setup>) =>
  Object.fromEntries(w.state.entries.map((e) => [e.id, e.rateCents / 100]));

describe("preço de cada período", () => {
  it("mudar o preço muda todos os registos do período e nenhum dos outros", () => {
    const w = setup();
    const { effect } = w.do(update({ rateCents: 5000 }));
    expect(rates(w)).toEqual({ a: 40, b: 40, c: 50, d: 50 });
    expect(effect).toMatchObject({
      repriced: { entries: 2, minutes: 150 },
      before: { cents: 11_250 },
      after: { cents: 12_500 },
      projectCents: { before: 21_250, after: 22_500 },
    });
  });

  it("a pré-visualização não altera nada", () => {
    const w = setup();
    const before = structuredClone(w.state);
    w.run(update({ rateCents: 5000 }));
    expect(w.state).toEqual(before);
  });

  it("mudar o preço também iguala os registos que tinham outro", () => {
    const w = setup({ entries: [entry("x", "2026-12-01", 60, 38)] });
    w.do(update({ rateCents: 5000 }));
    expect(rates(w)).toEqual({ x: 50 });
  });
});

describe("datas de cada período", () => {
  it("um registo que passa para o período vizinho fica com o preço do período onde entra", () => {
    const w = setup();
    const { effect } = w.do(update({ start: "2026-11-19", adjustNeighbours: true }));
    expect(w.state.periods.find((p) => p.id === "nov")!.end).toBe("2026-11-18");
    expect(rates(w)).toEqual({ a: 40, b: 45, c: 45, d: 45 });
    expect(effect!.neighbours).toHaveLength(1);
    expect(effect!.repriced).toEqual({ entries: 1, minutes: 90 });
  });

  it("sem o acordo da pessoa, chocar com o vizinho é recusado", () => {
    const w = setup();
    expect(w.run(update({ start: "2026-11-19" }))).toMatchObject({
      ok: false,
      error: "periodOverlaps",
      conflict: { start: nov.start, end: nov.end },
    });
  });

  it("alongar o período empurra o início do seguinte", () => {
    const w = setup();
    w.do(
      update({
        id: "nov",
        start: nov.start,
        end: "2026-11-25",
        rateCents: 4000,
        adjustNeighbours: true,
      }),
    );
    expect(w.state.periods.find((p) => p.id === "dec")).toMatchObject({
      start: "2026-11-26",
      end: "2026-12-20",
    });
    expect(rates(w)).toEqual({ a: 40, b: 40, c: 40, d: 45 });
  });

  it("não engole o vizinho inteiro, nem mexe num vizinho faturado", () => {
    expect(setup().refuses(update({ start: "2026-10-01", adjustNeighbours: true }))).toBe(
      "periodSwallowed",
    );
    const w = setup({ periods: [{ ...nov, invoiced: true }, dec] });
    expect(w.refuses(update({ start: "2026-11-19", adjustNeighbours: true }))).toBe(
      "neighbourInvoiced",
    );
  });

  it("encurtar deixa horas fora de período, com o preço que tinham", () => {
    const w = setup();
    const { effect } = w.do(update({ end: "2026-12-15" }));
    expect(effect!.left).toEqual({ entries: 1, minutes: 30 });
    expect(rates(w)).toEqual({ a: 40, b: 40, c: 45, d: 45 });
    const s = projectSummary("p1", w.state.periods, w.state.entries);
    expect(s.outside).toMatchObject({ entries: 1, minutes: 30 });
    expect(s.total.minutes).toBe(300);
  });

  it("mudar só as datas não muda os preços de quem já lá estava, mesmo diferentes", () => {
    const w = setup({
      entries: [entry("x", "2026-12-01", 60, 38), entry("y", "2026-12-22", 60, 99)],
    });
    w.do(update({ end: "2026-12-25" }));
    expect(rates(w)).toEqual({ x: 38, y: 45 });
    expect(projectSummary("p1", w.state.periods, w.state.entries).periods[1]!.otherPrice).toBe(1);
  });

  it("fim antes do início é recusado; um período de um só dia é aceite", () => {
    const w = setup();
    expect(w.refuses(update({ end: "2026-11-20" }))).toBe("endBeforeStart");
    expect(w.refuses(update({ end: "2026-11-21" }))).toBe("accepted");
  });

  it("criar um período por cima de outro é recusado; numa falha, dá o preço às horas de lá", () => {
    const w = setup({ entries: [entry("x", "2026-12-22", 60, 45)] });
    const create = (start: string): Command => ({
      type: "period.create",
      projectId: "p1",
      start,
      end: "2027-01-10",
      rateCents: 6000,
      plannedMinutes: null,
    });
    expect(w.refuses(create("2026-12-20"))).toBe("periodOverlaps");
    w.do(create("2026-12-22"));
    expect(rates(w)).toEqual({ x: 60 });
  });
});

describe("apagar, faturar e reabrir", () => {
  it("apagar um período não apaga horas nem muda preços", () => {
    const w = setup();
    w.do({ type: "period.delete", id: "nov" });
    expect(rates(w)).toEqual({ a: 40, b: 40, c: 45, d: 45 });
    expect(projectSummary("p1", w.state.periods, w.state.entries).outside.entries).toBe(2);
    expect(w.refuses({ type: "period.delete", id: "dec" })).toBe("onlyPeriod");
  });

  it("apagar o último período desliga a criação automática", () => {
    const w = setup({ projects: [project({ autoPeriods: true })] });
    w.do({ type: "period.delete", id: "dec" });
    w.do({ type: "periods.ensure" });
    expect(w.state.periods).toEqual([nov]);
  });

  it("um período faturado fica fechado a tudo, e reabre", () => {
    const w = setup();
    w.do({ type: "period.invoice", id: "dec" });
    const change = {
      projectId: "p1",
      start: "09:00",
      end: "10:00",
      description: "",
      billable: true,
    };
    const closed: Command[] = [
      update({ rateCents: 1 }),
      update({ end: "2026-12-15" }),
      { type: "period.delete", id: "dec" },
      { type: "entry.delete", id: "c" },
      { type: "entry.update", id: "c", day: "2026-12-21", ...change },
      { type: "entry.update", id: "a", day: "2026-12-01", ...change },
      { type: "entry.create", day: "2026-12-01", ...change },
    ];
    for (const command of closed)
      expect(w.refuses(command), JSON.stringify(command)).toBe("periodInvoiced");
    w.do({ type: "period.reopen", id: "dec" });
    for (const command of closed)
      expect(w.refuses(command), JSON.stringify(command)).toBe("accepted");
  });

  it("só se fatura depois de acabar e sem cronómetro lá dentro", () => {
    const w = setup();
    w.now = "2026-12-20T23:30:00.000Z";
    expect(w.refuses({ type: "period.invoice", id: "dec" })).toBe("periodNotOver");
    w.do({ type: "timer.start", projectId: "p1", description: "", billable: true });
    w.now = "2026-12-21T00:30:00.000Z";
    expect(w.refuses({ type: "period.invoice", id: "dec" })).toBe("periodHasTimer");
    w.do({ type: "timer.stop", startedAt: w.state.timer!.startedAt });
    expect(w.refuses({ type: "period.invoice", id: "dec" })).toBe("accepted");
  });
});

describe("horas fora de período", () => {
  it("usam o preço do período anterior mais próximo e, antes de todos, o do primeiro", () => {
    const periods = [nov, period("feb", "2027-02-01", "2027-02-28", 60)];
    expect(rateOn(periods, "p1", "2026-12-25")).toBe(4000);
    expect(rateOn(periods, "p1", "2027-03-05")).toBe(6000);
    expect(rateOn(periods, "p1", "2026-01-01")).toBe(4000);
  });
});

describe("período seguinte automático", () => {
  const chain = (first: ReturnType<typeof period>, until: string) =>
    missingPeriods(first, until, () => "x").map((p) => `${p.start} ${p.end}`);

  it("começa no dia a seguir, dura um mês e copia o preço", () => {
    expect(chain(dec, "2027-02-01")).toEqual(["2026-12-21 2027-01-20", "2027-01-21 2027-02-20"]);
    expect(
      missingPeriods({ ...dec, plannedMinutes: 600 }, "2026-12-21", () => "x")[0],
    ).toMatchObject({
      rateCents: 4500,
      plannedMinutes: 600,
      invoiced: false,
    });
  });

  it("que começa no dia 31 passa por fevereiro e volta ao dia 31", () => {
    expect(chain(period("j", "2026-12-31", "2027-01-30", 1), "2027-04-30")).toEqual([
      "2027-01-31 2027-02-27",
      "2027-02-28 2027-03-30",
      "2027-03-31 2027-04-29",
      "2027-04-30 2027-05-30",
    ]);
  });

  it("nos dias 29 e 30 também, com ano bissexto", () => {
    expect(chain(period("j", "2026-12-30", "2027-01-29", 1), "2027-03-30")).toEqual([
      "2027-01-30 2027-02-27",
      "2027-02-28 2027-03-29",
      "2027-03-30 2027-04-29",
    ]);
    expect(chain(period("j", "2027-12-29", "2028-01-28", 1), "2028-03-01")).toEqual([
      "2028-01-29 2028-02-28",
      "2028-02-29 2028-03-28",
    ]);
  });

  it("segue um fim ajustado à mão", () => {
    expect(chain(period("j", "2026-11-21", "2026-12-23", 1), "2027-01-24")).toEqual([
      "2026-12-24 2027-01-23",
      "2027-01-24 2027-02-23",
    ]);
  });

  it("cria os que faltam até hoje, uma só vez, e nunca em projetos arquivados", () => {
    const w = setup({ projects: [project({ autoPeriods: true })], periods: [nov] });
    w.do({ type: "periods.ensure" });
    w.do({ type: "periods.ensure" });
    expect(w.state.periods.map((p) => p.start)).toEqual(["2026-10-21", "2026-11-21", "2026-12-21"]);
    const archived = setup({
      projects: [project({ autoPeriods: true, archived: true })],
      periods: [nov],
    });
    archived.do({ type: "periods.ensure" });
    expect(archived.state.periods).toHaveLength(1);
  });
});

describe("períodos que a app cria por causa de uma mudança", () => {
  const start = () =>
    world(
      {
        projects: [project({ autoPeriods: true })],
        periods: [period("a", "2026-12-01", "2026-12-31", 45)],
        entries: [entry("x", "2026-12-10", 60, 45), entry("y", "2026-12-22", 60, 45)],
      },
      "2026-12-28T12:00:00.000Z",
    );
  const shorter = (rateCents: number) =>
    update({ id: "a", start: "2026-12-01", end: "2026-12-20", rateCents });

  it("encurtar o último mostra o período seguinte e as horas dele ficam com o preço novo", () => {
    const w = start();
    const { effect } = w.do(shorter(5000));
    expect(effect).toMatchObject({
      created: [{ start: "2026-12-21", end: "2027-01-20" }],
      left: { entries: 0 },
      repriced: { entries: 2 },
      projectCents: { before: 9000, after: 10_000 },
    });
    expect(rates(w)).toEqual({ x: 50, y: 50 });
    // The next visit has nothing left to create.
    w.do({ type: "periods.ensure" });
    expect(w.state.periods).toHaveLength(2);
  });

  it("dá o mesmo que criar o período seguinte à mão", () => {
    const byHand = start();
    byHand.state.projects = [project({ autoPeriods: false })];
    byHand.do(shorter(5000));
    byHand.do({
      type: "period.create",
      projectId: "p1",
      start: "2026-12-21",
      end: "2027-01-20",
      rateCents: 5000,
      plannedMinutes: null,
    });
    const byItself = start();
    byItself.do(shorter(5000));
    expect(rates(byItself)).toEqual(rates(byHand));
  });

  it("num projeto arquivado não cria nenhum", () => {
    const w = start();
    w.state.projects = [project({ autoPeriods: true, archived: true })];
    expect(w.do(shorter(4500)).effect).toMatchObject({ created: [], left: { entries: 1 } });
  });
});

describe("registos com outro preço", () => {
  it("o aviso conta os faturáveis a zero e ignora os não faturáveis", () => {
    const list = [
      entry("a", "2026-12-01", 60, 0),
      entry("b", "2026-12-01", 60, 45),
      entry("c", "2026-12-01", 60, 0, { billable: false }),
    ];
    expect(otherPriced(list, dec)).toBe(1);
  });

  it("aplicar o preço do período iguala-os sem ser preciso mudar o preço", () => {
    const w = setup({ entries: [entry("x", "2026-12-01", 60, 0)] });
    w.do(update());
    expect(rates(w)).toEqual({ x: 0 });
    const { effect } = w.do(update({ applyPrice: true }));
    expect(effect).toMatchObject({ before: { cents: 0 }, after: { cents: 4500 } });
    expect(rates(w)).toEqual({ x: 45 });
  });
});

describe("dois separadores ou dois dispositivos", () => {
  const start = () =>
    world(
      {
        projects: [project({ autoPeriods: true })],
        periods: [period("a", "2026-12-01", "2026-12-31", 45)],
        entries: [entry("x", "2026-12-10", 60, 45), entry("y", "2026-12-22", 60, 45)],
      },
      "2026-12-28T12:00:00.000Z",
    );
  const was = { start: "2026-12-01", end: "2026-12-31", rateCents: 4500, plannedMinutes: null };
  const shorter = { start: "2026-12-01", end: "2026-12-20", rateCents: 4500 };

  it("se o preço mudou no outro, confirmar a revisão antiga não grava nada", () => {
    const w = start();
    const shown = w.run(update({ id: "a", ...shorter, was }));
    const seen = JSON.stringify(shown.ok && shown.effect);
    w.do(update({ id: "a", ...was, rateCents: 6000 }));
    expect(w.refuses(update({ id: "a", ...shorter, was, seen }))).toBe("formOutdated");
    expect(rates(w)).toEqual({ x: 60, y: 60 });
  });

  it("um formulário aberto antes não repõe o preço antigo, mesmo sem horas no período", () => {
    const w = start();
    w.state.entries = [];
    w.do(update({ id: "a", ...was, rateCents: 6000 }));
    expect(w.refuses(update({ id: "a", ...was, plannedMinutes: 600, was }))).toBe("formOutdated");
  });

  it("se entraram horas depois da revisão, mostra outra vez; sem mudanças, grava o que mostrou", () => {
    const w = start();
    const command = update({ id: "a", ...was, rateCents: 5000, was });
    const shown = w.run(command);
    const seen = JSON.stringify(shown.ok && shown.effect);
    const kept = w.state;
    w.state = { ...kept, entries: [...kept.entries, entry("z", "2026-12-23", 60, 45)] };
    expect(w.refuses({ ...command, seen } as Command)).toBe("valuesChanged");
    w.state = kept;
    w.do({ ...command, seen } as Command);
    expect(rates(w)).toEqual({ x: 50, y: 50 });
  });

  it("marcar como faturado confirma o total que estava no ecrã", () => {
    const w = start();
    w.now = "2027-01-05T12:00:00.000Z";
    const invoice = (cents: number): Command => ({
      type: "period.invoice",
      id: "a",
      seen: { minutes: 120, cents },
    });
    expect(w.refuses(invoice(8000))).toBe("valuesChanged");
    expect(w.refuses(invoice(9000))).toBe("accepted");
  });
});

it("a revisão diz o preço do período criado, que pode não ser o do período em edição", () => {
  const w = world(
    {
      projects: [project({ autoPeriods: true })],
      periods: [
        period("nov", "2026-11-01", "2026-11-30", 40),
        period("dec", "2026-12-01", "2026-12-31", 50),
      ],
    },
    "2026-12-28T12:00:00.000Z",
  );
  const { effect } = w.do(
    update({ id: "dec", start: "2026-10-01", end: "2026-10-31", rateCents: 5000 }),
  );
  expect(effect!.created).toEqual([{ start: "2026-12-01", end: "2026-12-31", rateCents: 4000 }]);
});
