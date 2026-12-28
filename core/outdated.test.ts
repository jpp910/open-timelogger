import { describe, expect, it } from "vitest";
import type { Command } from "./commands";
import { commandSchema, requestSchema } from "./commands";
import type { State } from "./types";
import { entry, period, project, world } from "./test-helpers";

// The app open in two places. Each case: what the old screen sends, and what changed elsewhere
// after that screen was drawn. Nothing may be saved over it.

const p = project();
const a = period("a", "2026-12-01", "2026-12-20", 40);
const b = period("b", "2026-12-21", "2027-01-20", 40);
const x = entry("x", "2026-12-10", 180, 40);
const timer = {
  projectId: "p1",
  description: "Antigo",
  billable: true,
  startedAt: "2026-12-28T09:00:00.000Z",
  timeZone: "Europe/Lisbon",
};
const start = (over: Partial<State> = {}) =>
  world(
    { projects: [p, project({ id: "p2" })], periods: [a, b], entries: [x], timer, ...over },
    "2026-12-28T12:00:00.000Z",
  );
const { archived: _archived, ...fields } = p;
const hours = { projectId: "p1", description: "", billable: true, day: "2026-12-10" };

const CASES: Record<string, { sent: Command; elsewhere: Partial<State>; error: string }> = {
  "mudar um projeto": {
    sent: { type: "project.update", ...fields, name: "Outro", was: p },
    elsewhere: { projects: [{ ...p, notes: "novas" }] },
    error: "formOutdated",
  },
  "apagar um projeto sem horas, com notas novas": {
    sent: { type: "project.delete", id: "p2", was: project({ id: "p2" }) },
    elsewhere: { projects: [p, { ...project({ id: "p2" }), notes: "novas" }] },
    error: "formOutdated",
  },
  "mudar um período": {
    sent: {
      type: "period.update",
      ...a,
      plannedMinutes: 60,
      adjustNeighbours: true,
      was: a,
    } as Command,
    elsewhere: { periods: [{ ...a, rateCents: 6000 }, b] },
    error: "formOutdated",
  },
  "apagar um período": {
    sent: { type: "period.delete", id: "a", was: a },
    elsewhere: { periods: [{ ...a, rateCents: 6000 }, b] },
    error: "formOutdated",
  },
  "marcar um período como faturado, com outras datas": {
    sent: { type: "period.invoice", id: "a", was: a },
    elsewhere: { periods: [{ ...a, end: "2026-12-15" }, b] },
    error: "formOutdated",
  },
  "marcar um período como faturado, com outro total": {
    sent: { type: "period.invoice", id: "a", was: a, seen: { minutes: 180, cents: 12_000 } },
    elsewhere: { entries: [x, entry("y", "2026-12-11", 60, 40)] },
    error: "valuesChanged",
  },
  "reabrir um período": {
    sent: { type: "period.reopen", id: "a", was: { ...a, invoiced: true } },
    elsewhere: { periods: [{ ...a, invoiced: true, rateCents: 6000 }, b] },
    error: "formOutdated",
  },
  "mudar um registo já corrigido": {
    sent: {
      type: "entry.update",
      id: "x",
      ...hours,
      description: "Só o texto",
      start: "09:00",
      end: "12:00",
      was: x,
    },
    elsewhere: { entries: [entry("x", "2026-12-10", 60, 40)] },
    error: "formOutdated",
  },
  "mudar um registo de dia, com o preço desse dia já outro": {
    sent: {
      type: "entry.update",
      id: "x",
      ...hours,
      day: "2026-12-22",
      start: "09:00",
      end: "12:00",
      was: x,
      seenRate: 4000,
    },
    elsewhere: { periods: [a, { ...b, rateCents: 6000 }] },
    error: "priceChanged",
  },
  "acrescentar um registo com o preço já outro": {
    sent: { type: "entry.create", ...hours, start: "14:00", end: "15:00", seenRate: 4000 },
    elsewhere: { periods: [{ ...a, rateCents: 6000 }, b] },
    error: "priceChanged",
  },
  "apagar um registo já corrigido": {
    sent: { type: "entry.delete", id: "x", was: x },
    elsewhere: { entries: [entry("x", "2026-12-10", 60, 40)] },
    error: "formOutdated",
  },
  "mudar o cronómetro, que já é outro": {
    sent: {
      type: "timer.update",
      description: "Texto",
      was: { startedAt: timer.startedAt, description: "Antigo" },
    },
    elsewhere: {
      timer: { ...timer, projectId: "p2", startedAt: "2026-12-28T10:00:00.000Z" },
    },
    error: "timerChanged",
  },
  "mudar a descrição do cronómetro, já mudada": {
    sent: {
      type: "timer.update",
      description: "Texto",
      was: { startedAt: timer.startedAt, description: "Antigo" },
    },
    elsewhere: { timer: { ...timer, description: "Novo" } },
    error: "timerChanged",
  },
};

describe("um ecrã antigo não grava por cima do que mudou entretanto", () => {
  for (const [name, { sent, elsewhere, error }] of Object.entries(CASES)) {
    it(name, () => {
      expect(commandSchema.safeParse(sent).success).toBe(true);
      expect(start(elsewhere).refuses(sent)).toBe(error);
      // The same command, with nothing changed elsewhere, is accepted.
      const reopening = sent.type === "period.reopen";
      expect(start(reopening ? { periods: [{ ...a, invoiced: true }, b] } : {}).refuses(sent)).toBe(
        "accepted",
      );
    });
  }

  it("parar ou descartar um cronómetro antigo não mexe no novo", () => {
    for (const type of ["timer.stop", "timer.discard"] as const) {
      const w = start({ timer: { ...timer, startedAt: "2026-12-28T10:00:00.000Z" } });
      w.do({ type, startedAt: timer.startedAt });
      expect(w.state.timer!.startedAt).toBe("2026-12-28T10:00:00.000Z");
      expect(w.state.entries).toHaveLength(1);
    }
  });

  it("parar grava o que o ecrã mostra: descrição, projeto e faturável, num só pedido", () => {
    const { startedAt, projectId, description, billable } = timer;
    const was = { startedAt, projectId, description, billable };
    const shown = { projectId: "p2", description: "Final", billable: false };
    const w = start({ entries: [] });
    w.do({ type: "timer.stop", startedAt, ...shown, was });
    expect(w.state.timer).toBeNull();
    expect(w.state.entries).toHaveLength(1);
    expect(w.state.entries[0]).toMatchObject(shown);
    // Pressed twice, with everything saved: nothing more happens.
    w.do({ type: "timer.stop", startedAt, ...shown, was: { ...was, ...shown } });
    expect(w.state.entries).toHaveLength(1);
  });

  it("parar é recusado, e o cronómetro continua, se o ecrã já não estiver certo", () => {
    const { startedAt, projectId, description, billable } = timer;
    const was = { startedAt, projectId, description, billable };
    const stop: Command = { type: "timer.stop", startedAt, projectId, description, billable, was };
    for (const change of [{ projectId: "p2" }, { description: "Novo" }, { billable: false }]) {
      const w = start({ timer: { ...timer, ...change } });
      expect(w.refuses(stop)).toBe("timerChanged");
      expect(w.state.timer).toMatchObject(change);
    }
    const archived = start({ projects: [p, project({ id: "p2", archived: true })] });
    expect(archived.refuses({ ...stop, projectId: "p2" })).toBe("projectArchived");
    // Stopped elsewhere, with a change here still to be saved: the person has to know.
    expect(start({ timer: null }).refuses({ ...stop, description: "Meu" })).toBe("noTimer");
    expect(start({ timer: null }).refuses(stop)).toBe("accepted");
  });

  it("o servidor não aceita uma mudança que não diga o que o ecrã mostrava", () => {
    for (const { sent } of Object.values(CASES)) {
      if (!("was" in sent)) continue;
      expect(requestSchema.safeParse(sent).success).toBe(true);
      expect(requestSchema.safeParse({ ...sent, was: undefined }).success).toBe(false);
      expect(requestSchema.safeParse({ ...sent, was: {} }).success).toBe(false);
    }
    const { startedAt } = timer;
    expect(requestSchema.safeParse({ type: "timer.stop", startedAt }).success).toBe(false);
    expect(requestSchema.safeParse({ type: "timer.discard", startedAt }).success).toBe(true);
  });

  it("no cronómetro, só se grava o campo que mudou", () => {
    const w = start({ timer: { ...timer, description: "Novo" } });
    const { startedAt } = timer;
    w.do({ type: "timer.update", projectId: "p2", was: { startedAt, projectId: "p1" } });
    expect(w.state.timer).toMatchObject({ projectId: "p2", description: "Novo" });
    // The same change sent twice by the same screen (leaving the field and pressing Stop).
    w.do({ type: "timer.update", projectId: "p2", was: { startedAt, projectId: "p1" } });
  });

  it("um segundo clique em marcar ou reabrir não dá erro", () => {
    const w = start({ timer: null });
    w.do({ type: "period.invoice", id: "a", was: a });
    w.do({ type: "period.invoice", id: "a", was: a });
    w.do({ type: "period.reopen", id: "a", was: { ...a, invoiced: true } });
    w.do({ type: "period.reopen", id: "a", was: { ...a, invoiced: true } });
    expect(w.state.periods[0]!.invoiced).toBe(false);
  });

  it("arquivar só muda isso, e apagar um projeto com horas novas é recusado", () => {
    const w = start({ projects: [{ ...p, notes: "novas" }], timer: null });
    w.do({ type: "project.archive", id: "p1", archived: true });
    expect(w.state.projects[0]).toMatchObject({ notes: "novas", archived: true });
    expect(w.refuses({ type: "project.delete", id: "p1" })).toBe("projectHasEntries");
  });
});
