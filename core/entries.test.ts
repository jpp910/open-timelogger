import { describe, expect, it } from "vitest";
import type { Command } from "./commands";
import { entry, period, project, world } from "./test-helpers";
import { minutesOf, totals } from "./money";

const other = project({ id: "p2", code: "B", name: "Moradia" });
const setup = (over = {}) =>
  world({
    projects: [project(), other],
    periods: [
      period("nov", "2026-11-21", "2026-12-20", 45),
      period("dec", "2026-12-21", "2027-01-20", 50),
      { ...period("m", "2026-01-01", "2026-12-31", 40), projectId: "p2" },
    ],
    ...over,
  });
const start: Command = {
  type: "timer.start",
  projectId: "p1",
  description: "Pilares",
  billable: true,
};
const form = { projectId: "p1", description: "", billable: true };

describe("cronómetro", () => {
  it("só há um a contar", () => {
    const w = setup();
    w.do(start);
    expect(w.refuses(start)).toBe("timerRunning");
  });

  it("parar duas vezes não muda o fim nem cria outro registo", () => {
    const w = setup();
    w.do(start);
    const stop: Command = { type: "timer.stop", startedAt: w.now };
    w.now = "2026-12-22T13:30:59.000Z";
    w.do(stop);
    w.now = "2026-12-22T18:00:00.000Z";
    w.do(stop);
    expect(w.state.entries).toHaveLength(1);
    expect(minutesOf(w.state.entries[0]!)).toBe(90);
  });

  it("um clique atrasado não para um cronómetro novo", () => {
    const w = setup();
    w.do(start);
    const late: Command = { type: "timer.stop", startedAt: w.now };
    w.now = "2026-12-22T13:00:00.000Z";
    w.do(late);
    w.do(start);
    w.do(late);
    expect(w.state.timer).not.toBeNull();
  });

  it("à meia-noite divide-se, e cada parte tem o preço do período do seu dia", () => {
    const w = setup({});
    w.now = "2026-12-20T23:00:00.000Z";
    w.do(start);
    w.now = "2026-12-21T01:30:00.000Z";
    w.do({ type: "timer.stop", startedAt: w.state.timer!.startedAt });
    expect(w.state.entries.map((e) => [e.day, minutesOf(e), e.rateCents])).toEqual([
      ["2026-12-20", 60, 4500],
      ["2026-12-21", 90, 5000],
    ]);
  });

  it("à meia-noite dentro do mesmo período, as duas partes têm o mesmo preço", () => {
    const w = setup();
    w.now = "2026-12-22T23:00:00.000Z";
    w.do(start);
    w.now = "2026-12-23T01:00:00.000Z";
    w.do({ type: "timer.stop", startedAt: w.state.timer!.startedAt });
    expect(w.state.entries.map((e) => e.rateCents)).toEqual([5000, 5000]);
  });

  it("parar no primeiro dia de um período por criar cria-o antes", () => {
    const w = setup({
      projects: [project({ autoPeriods: true })],
      periods: [period("nov", "2026-11-21", "2026-12-20", 45)],
    });
    w.now = "2026-12-20T23:00:00.000Z";
    w.do(start);
    w.now = "2026-12-21T00:30:00.000Z";
    w.do({ type: "timer.stop", startedAt: w.state.timer!.startedAt });
    expect(w.state.periods.map((p) => p.start)).toEqual(["2026-11-21", "2026-12-21"]);
  });

  it("não passa para um projeto com o período de hoje faturado, nem arquivado", () => {
    const w = setup({
      projects: [project(), { ...other, archived: true }, project({ id: "p3" })],
      periods: [
        { ...period("x", "2026-12-01", "2026-12-31", 1, { invoiced: true }), projectId: "p3" },
      ],
    });
    w.do(start);
    expect(w.refuses({ ...form, type: "timer.update", projectId: "p2" })).toBe("projectArchived");
    expect(w.refuses({ ...form, type: "timer.update", projectId: "p3" })).toBe("periodInvoiced");
  });

  it("um projeto com o cronómetro a contar não se arquiva nem apaga", () => {
    const w = setup();
    w.do(start);
    expect(w.refuses({ type: "project.archive", id: "p1", archived: true })).toBe(
      "projectHasTimer",
    );
    expect(w.refuses({ type: "project.delete", id: "p1" })).toBe("projectHasTimer");
  });
});

describe("registos à mão", () => {
  const create = (over = {}): Command => ({
    ...form,
    type: "entry.create",
    day: "2026-12-22",
    start: "09:00",
    end: "10:30",
    ...over,
  });

  it("grava o preço do período do seu dia", () => {
    const w = setup();
    w.do(create());
    w.do(create({ day: "2026-12-20" }));
    expect(w.state.entries.map((e) => e.rateCents)).toEqual([5000, 4500]);
  });

  it("00:00 no fim é a meia-noite que acaba o dia", () => {
    const w = setup();
    w.do(create({ day: "2026-12-20", start: "22:00", end: "00:00" }));
    expect(w.state.entries[0]).toMatchObject({ day: "2026-12-20" });
    expect(minutesOf(w.state.entries[0]!)).toBe(120);
  });

  it("recusa fim antes do início, dias futuros e horas que não existem", () => {
    const w = setup();
    expect(w.refuses(create({ end: "08:00" }))).toBe("endBeforeStart");
    expect(w.refuses(create({ end: "09:00" }))).toBe("endBeforeStart");
    expect(w.refuses(create({ day: "2026-12-23" }))).toBe("futureDay");
    expect(w.refuses(create({ day: "2026-03-29", start: "01:30", end: "03:00" }))).toBe(
      "timeDoesNotExist",
    );
  });

  it("um projeto que não existe na conta é recusado", () => {
    expect(setup().refuses(create({ projectId: "de-outra-pessoa" }))).toBe("notFound");
  });
});

describe("editar registos", () => {
  const old = entry("a", "2026-12-18", 60, 38, {
    startedAt: "2026-12-18T09:00:20.250Z",
    endedAt: "2026-12-18T10:00:40.000Z",
  });
  const edit = (over = {}): Command => ({
    ...form,
    type: "entry.update",
    id: "a",
    day: "2026-12-18",
    start: "09:00",
    end: "10:00",
    ...over,
  });
  const after = (over = {}) => {
    const w = setup({ entries: [old] });
    w.do(edit(over));
    return w.state.entries[0]!;
  };

  it("mudar a descrição não mexe nas horas, nos segundos nem no preço", () => {
    expect(after({ description: "Novo" })).toEqual({ ...old, description: "Novo" });
  });

  it("mudar o dia dentro do mesmo período mantém o preço gravado", () => {
    expect(after({ day: "2026-12-10" })).toMatchObject({ day: "2026-12-10", rateCents: 3800 });
  });

  it("mudar para um dia de outro período, ou de projeto, grava o preço certo", () => {
    expect(after({ day: "2026-12-21" }).rateCents).toBe(5000);
    expect(after({ projectId: "p2" }).rateCents).toBe(4000);
  });

  it("um registo feito noutro fuso continua nas horas dele", () => {
    const brazil = entry("a", "2026-12-18", 60, 45, {
      timeZone: "America/Sao_Paulo",
      startedAt: "2026-12-18T12:00:00.000Z",
      endedAt: "2026-12-18T13:00:00.000Z",
    });
    const w = setup({ entries: [brazil] });
    w.do(edit({ start: "09:00", end: "11:00" }));
    expect(w.state.entries[0]!.endedAt).toBe("2026-12-18T14:00:00.000Z");
  });

  it("apagar tira só esse registo", () => {
    const w = setup({ entries: [old, entry("b", "2026-12-18", 60, 45)] });
    w.do({ type: "entry.delete", id: "a" });
    expect(w.state.entries.map((e) => e.id)).toEqual(["b"]);
  });
});

describe("projetos", () => {
  it("criar com o mínimo já dá para começar a contar", () => {
    const w = world();
    w.do({
      type: "project.create",
      code: "A",
      name: "Ponte",
      color: "navy",
      billable: true,
      notes: "",
      autoPeriods: true,
      period: { start: "2026-11-21", end: "2026-12-20", rateCents: 4500, plannedMinutes: null },
    });
    expect(w.state.periods).toHaveLength(2);
    w.do({ ...start, projectId: w.state.projects[0]!.id } as Command);
    expect(w.state.timer).not.toBeNull();
  });

  it("com horas não se apaga, arquiva-se; arquivado não aceita horas novas", () => {
    const w = setup({ entries: [entry("a", "2026-12-01", 60, 45)] });
    expect(w.refuses({ type: "project.delete", id: "p1" })).toBe("projectHasEntries");
    w.do({ type: "project.archive", id: "p1", archived: true });
    expect(w.refuses(start)).toBe("projectArchived");
    expect(totals(w.state.entries).minutes).toBe(60);
    w.do({ type: "project.delete", id: "p2" });
    expect(w.state.periods.map((p) => p.id)).toEqual(["nov", "dec"]);
  });
});

it("de um dia fora de período para outro também fora, o registo mantém o preço", () => {
  const w = setup({ entries: [entry("x", "2026-10-05", 60, 60)] });
  const move = (day: string): Command => ({
    type: "entry.update",
    id: "x",
    ...form,
    day,
    start: "10:00",
    end: "11:00",
  });
  w.do(move("2026-10-06"));
  expect(w.state.entries[0]!.rateCents).toBe(6000);
  w.do(move("2026-12-01"));
  expect(w.state.entries[0]!.rateCents).toBe(4500);
});

describe("a hora de fim é a do clique em Parar", () => {
  const stopped = (startedAt: string, pressedAt: string, now: string) => {
    const timer = {
      projectId: "p1",
      description: "",
      billable: true,
      startedAt,
      timeZone: "Europe/Lisbon",
    };
    const p = period("a", "2026-12-01", "2026-12-31", 40);
    const w = world({ projects: [project()], periods: [p], entries: [], timer }, now);
    w.do({ type: "timer.stop", startedAt, pressedAt });
    return w.state.entries.map((e) => [e.day, e.startedAt, e.endedAt]);
  };
  const nine = "2026-12-10T09:00:00.000Z";

  it("um pedido que demora 45 segundos a chegar não acrescenta 45 segundos", () => {
    const pressed = "2026-12-10T10:00:00.000Z";
    expect(stopped(nine, pressed, "2026-12-10T10:00:45.000Z")).toEqual([
      ["2026-12-10", nine, pressed],
    ]);
  });

  it("carregar antes da meia-noite e chegar depois não cria horas no dia seguinte", () => {
    const pressed = "2026-12-10T23:59:50.000Z";
    const from = "2026-12-10T22:00:00.000Z";
    expect(stopped(from, pressed, "2026-12-11T00:00:20.000Z")).toEqual([
      ["2026-12-10", from, pressed],
    ]);
  });

  it("um relógio errado não muda as horas em mais de 2 minutos, nem para o futuro", () => {
    const now = "2026-12-10T10:00:00.000Z";
    expect(stopped(nine, "2026-12-10T12:00:00.000Z", now)[0]![2]).toBe(now);
    expect(stopped(nine, "2026-12-10T07:00:00.000Z", now)[0]![2]).toBe("2026-12-10T09:58:00.000Z");
    // Started a moment ago: never an end before the start.
    const start = "2026-12-10T09:59:30.000Z";
    expect(stopped(start, "2026-12-10T07:00:00.000Z", now)[0]![2]).toBe("2026-12-10T09:59:31.000Z");
  });
});

describe("repetir um pedido cuja resposta se perdeu", () => {
  const id = "6f1c3c1e-0a8e-4c58-9d5e-2f2a4d1b7c11";

  it("guardar as mesmas horas outra vez não cria outro registo", () => {
    const w = setup();
    const create: Command = {
      type: "entry.create",
      id,
      projectId: "p1",
      day: "2026-12-18",
      start: "09:00",
      end: "10:30",
      description: "Visita",
      billable: true,
    };
    w.do(create);
    w.do(create);
    expect(w.state.entries.map((e) => e.id)).toEqual([id]);
    expect(totals(w.state.entries).minutes).toBe(90);
    // With other hours it is not the same: the person has to know that these were not saved.
    expect(w.refuses({ ...create, end: "11:00" })).toBe("alreadySaved");
    expect(w.refuses({ ...create, description: "Outra" })).toBe("alreadySaved");
    expect(totals(w.state.entries).minutes).toBe(90);
  });

  it("criar o mesmo projeto outra vez não cria outro", () => {
    const w = world();
    const create: Command = {
      type: "project.create",
      id,
      code: "A",
      name: "Ponte",
      color: "navy",
      billable: true,
      notes: "",
      autoPeriods: true,
      period: { start: "2026-11-21", end: "2026-12-20", rateCents: 4500, plannedMinutes: null },
    };
    w.do(create);
    w.do(create);
    expect(w.state.projects).toHaveLength(1);
    expect(w.state.periods).toHaveLength(2);
    expect(w.refuses({ ...create, period: { ...create.period, rateCents: 5000 } })).toBe(
      "alreadySaved",
    );
  });
});
