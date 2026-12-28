import type { Entry } from "./types";

/** Whole minutes of an entry: started seconds are not billed. */
export const minutesOf = (e: Pick<Entry, "startedAt" | "endedAt">) =>
  Math.max(0, Math.floor((Date.parse(e.endedAt) - Date.parse(e.startedAt)) / 60_000));

/** Value of some minutes, rounded to the cent (half a cent goes up), without decimals midway. */
export const centsFor = (minutes: number, rateCents: number) =>
  Math.floor((minutes * rateCents * 2 + 60) / 120);

export const centsOf = (e: Entry) => (e.billable ? centsFor(minutesOf(e), e.rateCents) : 0);

export type Totals = { entries: number; minutes: number; billableMinutes: number; cents: number };

/** Every total in the app is this sum of already rounded entries, so they always match. */
export function totals(entries: Entry[]): Totals {
  const t = { entries: entries.length, minutes: 0, billableMinutes: 0, cents: 0 };
  for (const e of entries) {
    const minutes = minutesOf(e);
    t.minutes += minutes;
    if (e.billable) t.billableMinutes += minutes;
    t.cents += centsOf(e);
  }
  return t;
}
