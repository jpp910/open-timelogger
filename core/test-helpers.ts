import type { Command } from "./commands";
import { apply, run, type EngineError, type Result } from "./engine";
import type { Entry, Period, Project, State } from "./types";

/** A small world for the tests: applies commands one after another, like the app does. */
export function world(start: Partial<State> = {}, now = "2026-12-22T12:00:00.000Z") {
  let n = 0;
  const w = {
    state: {
      timeZone: "Europe/Lisbon",
      projects: [],
      periods: [],
      entries: [],
      timer: null,
      ...start,
    } as State,
    now,
    run(command: Command): Result {
      return run(w.state, command, { now: w.now, newId: () => `n${++n}` });
    },
    /** Applies the command; fails the test if it is refused. */
    do(command: Command) {
      const result = w.run(command);
      if (!result.ok) throw new Error(`${command.type}: ${result.error}`);
      w.state = apply(w.state, result.changes);
      return result;
    },
    refuses(command: Command): EngineError | "accepted" {
      const result = w.run(command);
      return result.ok ? "accepted" : result.error;
    },
  };
  return w;
}

export const project = (over: Partial<Project> = {}): Project => ({
  id: "p1",
  code: "2026-014",
  name: "Ponte",
  color: "navy",
  billable: true,
  notes: "",
  archived: false,
  autoPeriods: false,
  ...over,
});

export const period = (
  id: string,
  start: string,
  end: string,
  rate: number,
  over: Partial<Period> = {},
): Period => ({
  id,
  projectId: "p1",
  start,
  end,
  rateCents: rate * 100,
  plannedMinutes: null,
  invoiced: false,
  anchorDay: Number(start.slice(8)),
  ...over,
});

/** An entry of some minutes, at 09:00 UTC. */
export const entry = (
  id: string,
  day: string,
  minutes: number,
  rate: number,
  over: Partial<Entry> = {},
): Entry => {
  const start = Date.parse(`${day}T09:00:00.000Z`);
  return {
    id,
    projectId: "p1",
    description: id,
    billable: true,
    startedAt: new Date(start).toISOString(),
    endedAt: new Date(start + minutes * 60_000).toISOString(),
    day,
    timeZone: "Europe/Lisbon",
    rateCents: rate * 100,
    ...over,
  };
};
