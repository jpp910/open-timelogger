import type { Command, CommandOf } from "./commands";
import { addDays, dayOfMonth, instantOf, local, startOfDay, today } from "./dates";
import { minutesIn, secondsOf, totals, type Totals } from "./money";
import { contains, missingPeriods, overlaps, periodOn, periodsOf, rateOn } from "./periods";
import type { Entry, Period, Project, State, Timer } from "./types";
import { projectSummary } from "./views";

// Every rule that changes something. `run` receives the state and a command and returns what
// changes, or why it cannot be done; it touches nothing itself. The server runs it with the
// person's rows locked and writes the changes in the same transaction: all or nothing.

export type EngineError =
  | "notFound"
  | "projectArchived"
  | "projectHasEntries"
  | "projectHasTimer"
  | "endBeforeStart"
  | "timeDoesNotExist"
  | "futureDay"
  | "periodOverlaps"
  | "periodSwallowed"
  | "neighbourInvoiced"
  | "periodInvoiced"
  | "periodNotOver"
  | "periodHasTimer"
  | "onlyPeriod"
  | "alreadySaved"
  | "formOutdated"
  | "valuesChanged"
  | "priceChanged"
  | "timerChanged"
  | "timerRunning"
  | "noTimer";

type Table<T> = { put: T[]; remove: string[] };
export type Changes = {
  projects: Table<Project>;
  periods: Table<Period>;
  entries: Table<Entry>;
  /** Absent: the timer stays as it is. */
  timer?: Timer | null;
  timeZone?: string;
};

/** What a change of period does to the hours already recorded, to show before saving. */
export type PeriodEffect = {
  /** Entries whose price changes. */
  repriced: { entries: number; minutes: number };
  before: Totals;
  after: Totals;
  /** Value of all the project's entries, inside and outside the period. */
  projectCents: { before: number; after: number };
  /** Entries left outside every period. */
  left: { entries: number; minutes: number };
  /** Periods shortened to make room. */
  neighbours: { before: Period; after: Period }[];
  /** Periods the app creates because of this change. */
  created: { start: string; end: string; rateCents: number }[];
};

export type Result =
  | { ok: true; changes: Changes; effect?: PeriodEffect }
  | { ok: false; error: EngineError; conflict?: { start: string; end: string } };

export type Env = { now: string; newId: () => string };

class Refused extends Error {
  constructor(
    readonly error: EngineError,
    readonly conflict?: Period,
  ) {
    super(error);
  }
}

const nothing = (): Changes => ({
  projects: { put: [], remove: [] },
  periods: { put: [], remove: [] },
  entries: { put: [], remove: [] },
});

export function isEmpty(c: Changes) {
  return (
    c.timer === undefined &&
    c.timeZone === undefined &&
    [c.projects, c.periods, c.entries].every((t) => !t.put.length && !t.remove.length)
  );
}

/** The entries `run` needs for a command: by project, by id, or none. */
export function entriesNeeded(
  command: Command,
  periods: Pick<Period, "id" | "projectId">[],
): { projectId?: string; id?: string } {
  switch (command.type) {
    case "period.create":
      return { projectId: command.projectId };
    case "period.update":
    case "period.invoice":
      return { projectId: periods.find((p) => p.id === command.id)?.projectId };
    case "project.delete":
      return { projectId: command.id };
    case "entry.update":
    case "entry.delete":
      return { id: command.id };
    case "entry.create":
      return command.id ? { id: command.id } : {};
    default:
      return {};
  }
}

export function run(state: State, command: Command, env: Env): Result {
  try {
    const done = HANDLERS[command.type](state, command as never, env);
    if ("seen" in command && typeof command.seen === "string") {
      if (JSON.stringify(done.effect) !== command.seen) throw new Refused("valuesChanged");
    }
    return { ok: true, ...done };
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    const { conflict } = error;
    return {
      ok: false,
      error: error.error,
      ...(conflict && { conflict: { start: conflict.start, end: conflict.end } }),
    };
  }
}

type Done = { changes: Changes; effect?: PeriodEffect };
type Handlers = { [T in Command["type"]]: (s: State, c: CommandOf<T>, env: Env) => Done };

function find<T extends { id: string }>(list: T[], id: string): T {
  const found = list.find((x) => x.id === id);
  if (!found) throw new Refused("notFound");
  return found;
}

/** Another tab or device changed the row since this screen showed it: nothing is saved. */
function assertAsSeen(row: object, was: Record<string, unknown> | undefined) {
  const now = new Map<string, unknown>(Object.entries(row));
  if (was && Object.entries(was).some(([key, value]) => now.get(key) !== value)) {
    throw new Refused("formOutdated");
  }
}

/**
 * The row this form creates is there already: its first answer was lost. Sent again as it was,
 * there is nothing to do; with something changed, the person has to know that it was not saved.
 */
function assertSameForm(row: object, form: object) {
  const saved = new Map<string, unknown>(Object.entries(row));
  if (Object.entries(form).some(([key, value]) => saved.get(key) !== value)) {
    throw new Refused("alreadySaved");
  }
}

function assertPrice(rateCents: number, seen: number | undefined) {
  if (seen !== undefined && seen !== rateCents) throw new Refused("priceChanged");
}

function openProject(state: State, id: string) {
  const project = find(state.projects, id);
  if (project.archived) throw new Refused("projectArchived");
  return project;
}

/** How long a Stop may take to arrive and still count from when it was pressed. */
export const STOP_DELAY_MS = 2 * 60_000;

/** When Stop was pressed, never in the future nor too far back: a wrong clock changes little. */
function stopTime(pressedAt: string | undefined, now: string) {
  if (!pressedAt) return now;
  const latest = Date.parse(now);
  const time = Math.min(latest, Math.max(latest - STOP_DELAY_MS, Date.parse(pressedAt)));
  return new Date(time).toISOString();
}

/** The running timer with what a screen changed, if it is still as that screen showed it. */
function changedTimer(
  state: State,
  timer: Timer,
  change: Partial<Timer>,
  was: Record<string, unknown> | undefined,
  env: Env,
): Timer {
  const fields = { ...timer, ...change };
  for (const [key, value] of Object.entries(was ?? {})) {
    const now = timer[key as keyof Timer];
    // Saved already by this screen a moment ago: not a conflict.
    if (now !== value && (key === "startedAt" || now !== fields[key as keyof Timer])) {
      throw new Refused("timerChanged");
    }
  }
  if (fields.projectId !== timer.projectId) {
    openProject(state, fields.projectId);
    // Otherwise it could not be stopped later.
    for (const part of splitByDay(timer.startedAt, env.now, timer.timeZone)) {
      assertOpenDay(state.periods, fields.projectId, part.day);
    }
  }
  return fields;
}

/** The project's periods plus those still to be created until `day`. */
function periodsUntil(state: Pick<State, "periods">, project: Project, day: string, env: Env) {
  const existing = periodsOf(state.periods, project.id);
  const last = existing.at(-1);
  const created =
    project.autoPeriods && !project.archived && last ? missingPeriods(last, day, env.newId) : [];
  return { all: [...existing, ...created], created };
}

/**
 * Price of an entry on a day: the one there, except that an entry which stays in the same period,
 * or stays outside all of them, keeps its own. The dialog shows it before saving.
 */
export function entryPrice(
  state: Pick<State, "periods">,
  project: Project,
  day: string,
  env: Env,
  old?: Entry,
) {
  const { all, created } = periodsUntil(state, project, day, env);
  const from = old && periodOn(state.periods, old.projectId, old.day);
  const to = periodOn(all, project.id, day);
  const stays =
    old && old.projectId === project.id && (old.day === day || (from?.id ?? "") === (to?.id ?? ""));
  return { all, created, rateCents: stays ? old.rateCents : rateOn(all, project.id, day) };
}

function assertOpenDay(periods: Period[], projectId: string, day: string) {
  if (periodOn(periods, projectId, day)?.invoiced) throw new Refused("periodInvoiced");
}

/** Cuts an interval at each midnight of the time zone. */
export function splitByDay(startedAt: string, endedAt: string, timeZone: string) {
  const parts: { day: string; startedAt: string; endedAt: string }[] = [];
  let from = startedAt;
  for (;;) {
    const { day } = local(from, timeZone);
    const midnight = startOfDay(addDays(day, 1), timeZone);
    if (Date.parse(midnight) >= Date.parse(endedAt)) {
      parts.push({ day, startedAt: from, endedAt });
      return parts;
    }
    parts.push({ day, startedAt: from, endedAt: midnight });
    from = midnight;
  }
}

/** Instants of the clock times typed for a day. */
function instants(
  input: { day: string; start: string; end: string },
  timeZone: string,
  old?: Entry,
) {
  const same = old?.day === input.day ? old : undefined;
  // A time left as it was keeps its seconds.
  const startedAt =
    same && local(same.startedAt, timeZone).time === input.start
      ? same.startedAt
      : instantOf(input.day, input.start, timeZone);
  const endedAt =
    same && local(same.endedAt, timeZone).time === input.end
      ? same.endedAt
      : input.end === "00:00"
        ? startOfDay(addDays(input.day, 1), timeZone)
        : instantOf(input.day, input.end, timeZone);
  if (!startedAt || !endedAt) throw new Refused("timeDoesNotExist");
  if (Date.parse(endedAt) <= Date.parse(startedAt)) throw new Refused("endBeforeStart");
  return { startedAt, endedAt };
}

const count = (entries: Entry[]) => ({
  entries: entries.length,
  minutes: minutesIn(entries.reduce((sum, e) => sum + secondsOf(e), 0)),
});

/**
 * Replaces the project's periods and gives each entry its price: an entry that comes into a period
 * takes its price, even when it comes from the one next to it; one that leaves every period keeps
 * its own. `repriceId`: the period whose price changed, where every entry changes.
 */
function rearrange(
  state: State,
  projectId: string,
  before: Period[],
  after: Period[],
  focusId: string,
  repriceId: string | null,
): Done {
  const entries = state.entries.filter((e) => e.projectId === projectId);
  const updated = entries.map((e) => {
    const from = periodOn(before, projectId, e.day);
    const to = periodOn(after, projectId, e.day);
    const takesPrice = to && (to.id !== from?.id || to.id === repriceId);
    return takesPrice && e.rateCents !== to.rateCents ? { ...e, rateCents: to.rateCents } : e;
  });
  const inside = (periods: Period[], list: Entry[]) =>
    list.filter((e) => periodOn(periods, projectId, e.day)?.id === focusId);
  const changed = updated.filter((e, i) => e !== entries[i]);
  const changes = nothing();
  changes.periods.put = after.filter((p) => !before.includes(p));
  changes.entries.put = changed;
  return {
    changes,
    effect: {
      repriced: count(changed),
      before: totals(inside(before, entries)),
      after: totals(inside(after, updated)),
      projectCents: {
        before: projectSummary(projectId, before, entries).total.cents,
        after: projectSummary(projectId, after, updated).total.cents,
      },
      left: count(
        entries.filter(
          (e) => periodOn(before, projectId, e.day) && !periodOn(after, projectId, e.day),
        ),
      ),
      created: after
        .filter((p) => p.id !== focusId && !before.some((b) => b.id === p.id))
        .map(({ start, end, rateCents }) => ({ start, end, rateCents })),
      neighbours: after.flatMap((p) => {
        const old = before.find((b) => b.id === p.id);
        return old && old !== p && p.id !== focusId ? [{ before: old, after: p }] : [];
      }),
    },
  };
}

/**
 * The periods as they will be, with the ones the app creates by itself until today. A change that
 * leaves room for them creates them at once: the review shows them and their hours get their price.
 */
function withNext(state: State, projectId: string, periods: Period[], env: Env) {
  const project = find(state.projects, projectId);
  return periodsUntil({ periods }, project, today(env.now, state.timeZone), env).all;
}

/** `other` without the days of `range`, or why that is not possible. */
function shorten(other: Period, range: { start: string; end: string }): Period {
  if (other.invoiced) throw new Refused("neighbourInvoiced", other);
  if (range.start <= other.start && other.end <= range.end) {
    throw new Refused("periodSwallowed", other);
  }
  // It would be split in two: that is not an adjustment.
  if (other.start < range.start && range.end < other.end) {
    throw new Refused("periodOverlaps", other);
  }
  if (other.start < range.start) return { ...other, end: addDays(range.start, -1) };
  const start = addDays(range.end, 1);
  return { ...other, start, anchorDay: dayOfMonth(start) };
}

const HANDLERS: Handlers = {
  "project.create"(state, { type: _type, id, period, ...fields }, env) {
    const saved = state.projects.find((p) => p.id === id);
    if (saved) {
      assertSameForm(saved, fields);
      assertSameForm(periodsOf(state.periods, saved.id)[0] ?? {}, period);
      return { changes: nothing() };
    }
    if (period.end < period.start) throw new Refused("endBeforeStart");
    const changes = nothing();
    const project: Project = { id: id ?? env.newId(), ...fields, archived: false };
    const first: Period = {
      id: env.newId(),
      projectId: project.id,
      ...period,
      invoiced: false,
      anchorDay: dayOfMonth(period.start),
    };
    const day = today(env.now, state.timeZone);
    changes.projects.put = [project];
    changes.periods.put = [
      first,
      ...(project.autoPeriods ? missingPeriods(first, day, env.newId) : []),
    ];
    return { changes };
  },

  "project.update"(state, { type: _type, was, ...fields }) {
    const old = find(state.projects, fields.id);
    assertAsSeen(old, was);
    const changes = nothing();
    changes.projects.put = [{ ...old, ...fields }];
    return { changes };
  },

  "project.archive"(state, { id, archived }) {
    const project = find(state.projects, id);
    if (archived && state.timer?.projectId === id) throw new Refused("projectHasTimer");
    const changes = nothing();
    changes.projects.put = [{ ...project, archived }];
    return { changes };
  },

  "project.delete"(state, { id, was }) {
    assertAsSeen(find(state.projects, id), was);
    if (state.timer?.projectId === id) throw new Refused("projectHasTimer");
    if (state.entries.some((e) => e.projectId === id)) throw new Refused("projectHasEntries");
    const changes = nothing();
    changes.periods.remove = periodsOf(state.periods, id).map((p) => p.id);
    changes.projects.remove = [id];
    return { changes };
  },

  "period.create"(state, { type: _type, seen: _seen, ...fields }, env) {
    find(state.projects, fields.projectId);
    if (fields.end < fields.start) throw new Refused("endBeforeStart");
    const before = periodsOf(state.periods, fields.projectId);
    const conflict = before.find((p) => overlaps(p, fields));
    if (conflict) throw new Refused("periodOverlaps", conflict);
    const period: Period = {
      id: env.newId(),
      ...fields,
      invoiced: false,
      anchorDay: dayOfMonth(fields.start),
    };
    const after = withNext(state, fields.projectId, [...before, period], env);
    return rearrange(state, fields.projectId, before, after, period.id, null);
  },

  "period.update"(state, command, env) {
    const { type: _type, seen: _seen, was, adjustNeighbours, applyPrice, ...fields } = command;
    const old = find(state.periods, fields.id);
    if (old.invoiced) throw new Refused("periodInvoiced");
    assertAsSeen(old, was);
    if (fields.end < fields.start) throw new Refused("endBeforeStart");
    const before = periodsOf(state.periods, old.projectId);
    const period: Period = {
      ...old,
      ...fields,
      anchorDay: fields.start === old.start ? old.anchorDay : dayOfMonth(fields.start),
    };
    const moved = before.map((p) => {
      if (p.id === old.id) return period;
      if (!overlaps(p, period)) return p;
      const shorter = shorten(p, period);
      if (!adjustNeighbours) throw new Refused("periodOverlaps", p);
      return shorter;
    });
    const after = withNext(state, old.projectId, moved, env);
    const repriceId = applyPrice || fields.rateCents !== old.rateCents ? old.id : null;
    return rearrange(state, old.projectId, before, after, old.id, repriceId);
  },

  "period.delete"(state, { id, was }) {
    const period = find(state.periods, id);
    if (period.invoiced) throw new Refused("periodInvoiced");
    assertAsSeen(period, was);
    const own = periodsOf(state.periods, period.projectId);
    // The price of the next hours comes from the periods: one has to stay.
    if (own.length === 1) throw new Refused("onlyPeriod");
    const changes = nothing();
    changes.periods.remove = [id];
    // Otherwise the next visit would create it again.
    const project = find(state.projects, period.projectId);
    if (own.at(-1) === period && project.autoPeriods) {
      changes.projects.put = [{ ...project, autoPeriods: false }];
    }
    return { changes };
  },

  "period.invoice"(state, { id, was, seen }, env) {
    const period = find(state.periods, id);
    // A second click finds it done.
    if (!period.invoiced) assertAsSeen(period, was);
    if (period.end >= today(env.now, state.timeZone)) throw new Refused("periodNotOver");
    const { timer } = state;
    if (timer?.projectId === period.projectId) {
      const started = local(timer.startedAt, timer.timeZone).day;
      if (started <= period.end) throw new Refused("periodHasTimer");
    }
    if (seen && !period.invoiced) {
      const sum = totals(
        state.entries.filter((e) => e.projectId === period.projectId && contains(period, e.day)),
      );
      if (sum.minutes !== seen.minutes || sum.cents !== seen.cents) {
        throw new Refused("valuesChanged");
      }
    }
    const changes = nothing();
    if (!period.invoiced) changes.periods.put = [{ ...period, invoiced: true }];
    return { changes };
  },

  "period.reopen"(state, { id, was }) {
    const period = find(state.periods, id);
    if (period.invoiced) assertAsSeen(period, was);
    const changes = nothing();
    if (period.invoiced) changes.periods.put = [{ ...period, invoiced: false }];
    return { changes };
  },

  "periods.ensure"(state, _command, env) {
    const changes = nothing();
    const day = today(env.now, state.timeZone);
    for (const project of state.projects) {
      changes.periods.put.push(...periodsUntil(state, project, day, env).created);
    }
    return { changes };
  },

  "timer.start"(state, { type: _type, ...fields }, env) {
    if (state.timer) throw new Refused("timerRunning");
    const project = openProject(state, fields.projectId);
    assertOpenDay(state.periods, project.id, today(env.now, state.timeZone));
    return {
      changes: {
        ...nothing(),
        timer: { ...fields, startedAt: env.now, timeZone: state.timeZone },
      },
    };
  },

  "timer.update"(state, { type: _type, was, ...change }, env) {
    if (!state.timer) throw new Refused("noTimer");
    const timer = changedTimer(state, state.timer, change, was, env);
    return { changes: { ...nothing(), timer } };
  },

  "timer.stop"(state, { type: _type, startedAt, pressedAt, was, ...change }, env) {
    // Stopped already, here or on another device: the end stays the same.
    if (!state.timer || Date.parse(state.timer.startedAt) !== Date.parse(startedAt)) {
      // Unless this screen had something not saved yet: then it has to know.
      const unsaved = Object.entries(change).some(([key, value]) => was && was[key] !== value);
      if (unsaved) throw new Refused(state.timer ? "timerChanged" : "noTimer");
      return { changes: nothing() };
    }
    const pressed = stopTime(pressedAt, env.now);
    const timer = changedTimer(state, state.timer, change, was, { ...env, now: pressed });
    const project = find(state.projects, timer.projectId);
    // At least one second, even if the server's clock was set back.
    const end = Math.max(Date.parse(pressed), Date.parse(timer.startedAt) + 1000);
    const parts = splitByDay(timer.startedAt, new Date(end).toISOString(), timer.timeZone);
    const { all, created } = periodsUntil(state, project, parts.at(-1)!.day, env);
    const changes: Changes = { ...nothing(), timer: null };
    changes.periods.put = created;
    changes.entries.put = parts.map((part) => {
      assertOpenDay(all, project.id, part.day);
      return {
        id: env.newId(),
        projectId: project.id,
        description: timer.description,
        billable: timer.billable,
        ...part,
        timeZone: timer.timeZone,
        rateCents: rateOn(all, project.id, part.day),
      };
    });
    return { changes };
  },

  "timer.discard"(state, { startedAt }) {
    const same = state.timer && Date.parse(state.timer.startedAt) === Date.parse(startedAt);
    return { changes: same ? { ...nothing(), timer: null } : nothing() };
  },

  "entry.create"(state, { type: _type, id, start, end, seenRate, ...fields }, env) {
    const saved = state.entries.find((e) => e.id === id);
    if (saved) {
      const times = instants({ day: fields.day, start, end }, saved.timeZone, saved);
      assertSameForm(saved, { ...fields, ...times });
      return { changes: nothing() };
    }
    const project = openProject(state, fields.projectId);
    if (fields.day > today(env.now, state.timeZone)) throw new Refused("futureDay");
    const when = instants({ day: fields.day, start, end }, state.timeZone);
    const { all, created, rateCents } = entryPrice(state, project, fields.day, env);
    assertOpenDay(all, project.id, fields.day);
    assertPrice(rateCents, seenRate);
    const changes = nothing();
    changes.periods.put = created;
    changes.entries.put = [
      {
        id: id ?? env.newId(),
        ...fields,
        ...when,
        timeZone: state.timeZone,
        rateCents,
      },
    ];
    return { changes };
  },

  "entry.update"(state, { type: _type, start, end, was, seenRate, ...fields }, env) {
    const old = find(state.entries, fields.id);
    assertAsSeen(old, was);
    const moved = fields.projectId !== old.projectId;
    const project = moved
      ? openProject(state, fields.projectId)
      : find(state.projects, fields.projectId);
    if (fields.day !== old.day && fields.day > today(env.now, old.timeZone)) {
      throw new Refused("futureDay");
    }
    assertOpenDay(state.periods, old.projectId, old.day);
    const when = instants({ day: fields.day, start, end }, old.timeZone, old);
    const { all, created, rateCents } = entryPrice(state, project, fields.day, env, old);
    assertOpenDay(all, project.id, fields.day);
    assertPrice(rateCents, seenRate);
    const changes = nothing();
    changes.periods.put = created;
    changes.entries.put = [
      {
        ...old,
        ...fields,
        ...when,
        rateCents,
      },
    ];
    return { changes };
  },

  "entry.delete"(state, { id, was }) {
    const entry = find(state.entries, id);
    assertAsSeen(entry, was);
    assertOpenDay(state.periods, entry.projectId, entry.day);
    const changes = nothing();
    changes.entries.remove = [id];
    return { changes };
  },

  "settings.timeZone"(_state, { timeZone }) {
    return { changes: { ...nothing(), timeZone } };
  },
};

/** The state after some changes (the demo keeps it in memory; the server writes to the database). */
export function apply(state: State, changes: Changes): State {
  const merge = <T extends { id: string }>(list: T[], { put, remove }: Table<T>) => {
    if (!put.length && !remove.length) return list;
    const map = new Map(list.map((x) => [x.id, x]));
    for (const id of remove) map.delete(id);
    for (const x of put) map.set(x.id, x);
    return [...map.values()];
  };
  return {
    timeZone: changes.timeZone ?? state.timeZone,
    projects: merge(state.projects, changes.projects),
    periods: merge(state.periods, changes.periods),
    entries: merge(state.entries, changes.entries),
    timer: changes.timer === undefined ? state.timer : changes.timer,
  };
}
