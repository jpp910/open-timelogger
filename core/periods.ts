import { addDays, dayOfMonth, monthDay } from "./dates";
import type { Period } from "./types";

// Billing periods of one project. They have any length and never overlap; gaps are allowed.

export const byStart = (a: Period, b: Period) => (a.start < b.start ? -1 : 1);

export const periodsOf = (periods: Period[], projectId: string) =>
  periods.filter((p) => p.projectId === projectId).sort(byStart);

export const contains = (p: Pick<Period, "start" | "end">, day: string) =>
  p.start <= day && day <= p.end;

export const periodOn = (periods: Period[], projectId: string, day: string) =>
  periods.find((p) => p.projectId === projectId && contains(p, day)) ?? null;

export const overlaps = (a: Pick<Period, "start" | "end">, b: Pick<Period, "start" | "end">) =>
  a.start <= b.end && b.start <= a.end;

/**
 * Price of a new entry: that of its day's period; outside every period, that of the nearest
 * previous one; before all of them, that of the first.
 */
export function rateOn(periods: Period[], projectId: string, day: string): number {
  const own = periodsOf(periods, projectId);
  const found =
    own.find((p) => contains(p, day)) ?? own.filter((p) => p.end < day).at(-1) ?? own[0];
  return found?.rateCents ?? 0;
}

/** The period that follows `last`: starts the next day, lasts a month and copies the rest. */
export function nextPeriod(last: Period, id: string): Period {
  const start = addDays(last.end, 1);
  // Still on the series of the last one? Then February keeps the 31st in mind.
  const anchorDay =
    start === monthDay(start, 0, last.anchorDay) ? last.anchorDay : dayOfMonth(start);
  return {
    ...last,
    id,
    start,
    end: addDays(monthDay(start, 1, anchorDay), -1),
    invoiced: false,
    anchorDay,
  };
}

/** End suggested for a first period that starts on `start`: a month. */
export const monthFrom = (start: string) => addDays(monthDay(start, 1, dayOfMonth(start)), -1);

/** The periods missing from the last one until `day`. */
export function missingPeriods(last: Period, day: string, newId: () => string): Period[] {
  const created: Period[] = [];
  let current = last;
  while (current.end < day) {
    current = nextPeriod(current, newId());
    created.push(current);
  }
  return created;
}
