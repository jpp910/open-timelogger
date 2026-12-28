import { addDays, eachDay, endOfMonth, local, startOfMonth, startOfWeek } from "./dates";
import { addTotals, secondsOf, totals, type Totals } from "./money";
import { periodOn, periodsOf } from "./periods";
import type { Entry, Period } from "./types";

// Figures of the screens. All of them add the seconds of the same entries (money.ts). Values are
// rounded once per project and price in each view, so a month can differ by a few cents from the
// invoices it touches (docs/RULES.md).

export type Segment = { projectId: string; seconds: number; billableSeconds: number };
export type Bar = { key: string; seconds: number; segments: Segment[] };

export function rangeOf(view: "day" | "week" | "month", day: string) {
  if (view === "day") return { from: day, to: day };
  if (view === "week") {
    const from = startOfWeek(day);
    return { from, to: addDays(from, 6) };
  }
  return { from: startOfMonth(day), to: endOfMonth(day) };
}

class Bars {
  private readonly bars = new Map<string, Map<string, Segment>>();
  constructor(private readonly keys: string[]) {
    for (const key of keys) this.bars.set(key, new Map());
  }
  add(key: string, entry: Entry, seconds: number) {
    const bar = this.bars.get(key);
    if (!bar || seconds === 0) return;
    const s = bar.get(entry.projectId) ?? {
      projectId: entry.projectId,
      seconds: 0,
      billableSeconds: 0,
    };
    s.seconds += seconds;
    if (entry.billable) s.billableSeconds += seconds;
    bar.set(entry.projectId, s);
  }
  list(order: string[]): Bar[] {
    return this.keys.map((key) => {
      const segments = [...this.bars.get(key)!.values()].sort(
        (a, b) => order.indexOf(a.projectId) - order.indexOf(b.projectId),
      );
      return { key, segments, seconds: segments.reduce((sum, s) => sum + s.seconds, 0) };
    });
  }
}

/** One bar per day, empty days included. `order`: the projects, from the bottom up. */
export function dayBars(entries: Entry[], from: string, to: string, order: string[]): Bar[] {
  const bars = new Bars(eachDay(from, to));
  for (const e of entries) bars.add(e.day, e, secondsOf(e));
  return bars.list(order);
}

/** One bar per hour of the day ("00" to "23"). */
export function hourBars(entries: Entry[], order: string[]): Bar[] {
  const bars = new Bars(Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0")));
  for (const e of entries) {
    let at = Date.parse(e.startedAt);
    let left = secondsOf(e);
    while (left > 0) {
      const { time, second } = local(at, e.timeZone);
      const seconds = Math.min(left, 3600 - Number(time.slice(3)) * 60 - second);
      bars.add(time.slice(0, 2), e, seconds);
      left -= seconds;
      at += seconds * 1000;
    }
  }
  return bars.list(order);
}

export type ProjectShare = Totals & { projectId: string; percent: number };

/** Projects of these entries, with most hours first. */
export function byProject(entries: Entry[]): ProjectShare[] {
  const groups = new Map<string, Entry[]>();
  for (const e of entries) groups.set(e.projectId, [...(groups.get(e.projectId) ?? []), e]);
  const all = totals(entries).seconds;
  return [...groups]
    .map(([projectId, list]) => {
      const t = totals(list);
      return { projectId, ...t, percent: all ? Math.round((t.seconds / all) * 100) : 0 };
    })
    .sort((a, b) => b.seconds - a.seconds);
}

export const daysWorked = (entries: Entry[]) => new Set(entries.map((e) => e.day)).size;

export type PeriodTotals = Totals & {
  periodId: string;
  /** Entries with a price other than the period's (dates changed, or brought from another app). */
  otherPrice: number;
};
export type ProjectSummary = {
  projectId: string;
  total: Totals;
  periods: PeriodTotals[];
  /** Hours on days without a period: counted in the total, in no invoice. */
  outside: Totals;
};

/** Billable entries with a price other than the period's, even at zero. */
export const otherPriced = (entries: Entry[], period: Pick<Period, "rateCents">) =>
  entries.filter((e) => e.billable && e.rateCents !== period.rateCents).length;

export function projectSummary(
  projectId: string,
  periods: Period[],
  entries: Entry[],
): ProjectSummary {
  const own = entries.filter((e) => e.projectId === projectId);
  const inside = new Map<string, Entry[]>();
  const outside: Entry[] = [];
  for (const e of own) {
    const period = periodOn(periods, projectId, e.day);
    if (!period) outside.push(e);
    else inside.set(period.id, [...(inside.get(period.id) ?? []), e]);
  }
  const invoices = periodsOf(periods, projectId).map((p) => {
    const list = inside.get(p.id) ?? [];
    return {
      periodId: p.id,
      ...totals(list),
      otherPrice: otherPriced(list, p),
    };
  });
  const rest = totals(outside);
  return { projectId, total: addTotals([...invoices, rest]), outside: rest, periods: invoices };
}

export const byTime = (a: Entry, b: Entry) =>
  a.day === b.day ? a.startedAt.localeCompare(b.startedAt) : a.day < b.day ? -1 : 1;
