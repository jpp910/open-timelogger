import type { Entry } from "./types";

// Hours and money. Everything is whole numbers, without decimals midway: seconds, hundredths of an
// hour and cents. The rule is in docs/RULES.md.

/** Whole seconds of an entry. */
export const secondsOf = (e: Pick<Entry, "startedAt" | "endedAt">) =>
  Math.max(0, Math.floor((Date.parse(e.endedAt) - Date.parse(e.startedAt)) / 1000));

/** Whole minutes in some seconds, to show them: "1h 30m" leaves out the seconds, the value does not. */
export const minutesIn = (seconds: number) => Math.floor(seconds / 60);
export const minutesOf = (e: Pick<Entry, "startedAt" | "endedAt">) => minutesIn(secondsOf(e));

/** Hours with two decimals, as a whole number: 5400 s → 150. Half a hundredth goes up. */
export const hundredthsIn = (seconds: number) => Math.floor((seconds + 18) / 36);

/** Value of some seconds at one price: hours with two decimals × price. Half a cent goes up. */
export const centsFor = (seconds: number, rateCents: number) =>
  Math.floor((hundredthsIn(seconds) * rateCents + 50) / 100);

export const centsOf = (e: Entry) => (e.billable ? centsFor(secondsOf(e), e.rateCents) : 0);

export type Totals = {
  entries: number;
  seconds: number;
  billableSeconds: number;
  minutes: number;
  billableMinutes: number;
  /** Billable hours as they are multiplied by the price, in hundredths. */
  hundredths: number;
  cents: number;
};

/**
 * Adds the seconds first and rounds once, for each project and price. So the total can differ a
 * little from the sum of the entries, each rounded by itself.
 */
export function totals(entries: Entry[]): Totals {
  let [seconds, billableSeconds, hundredths, cents] = [0, 0, 0, 0];
  const groups = new Map<string, { seconds: number; rateCents: number }>();
  for (const e of entries) {
    const mine = secondsOf(e);
    seconds += mine;
    if (!e.billable) continue;
    billableSeconds += mine;
    const key = `${e.rateCents} ${e.projectId}`;
    const group = groups.get(key) ?? { seconds: 0, rateCents: e.rateCents };
    group.seconds += mine;
    groups.set(key, group);
  }
  for (const g of groups.values()) {
    hundredths += hundredthsIn(g.seconds);
    cents += centsFor(g.seconds, g.rateCents);
  }
  return {
    entries: entries.length,
    seconds,
    billableSeconds,
    minutes: minutesIn(seconds),
    billableMinutes: minutesIn(billableSeconds),
    hundredths,
    cents,
  };
}

/** Adds totals already rounded: a project is the sum of its periods and of what is outside them. */
export function addTotals(parts: Totals[]): Totals {
  const add = (pick: (t: Totals) => number) => parts.reduce((sum, t) => sum + pick(t), 0);
  const [seconds, billableSeconds] = [add((t) => t.seconds), add((t) => t.billableSeconds)];
  return {
    entries: add((t) => t.entries),
    seconds,
    billableSeconds,
    minutes: minutesIn(seconds),
    billableMinutes: minutesIn(billableSeconds),
    hundredths: add((t) => t.hundredths),
    cents: add((t) => t.cents),
  };
}
