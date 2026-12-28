// The shapes the rules work with. They are plain data (instants are ISO strings in UTC, days are
// "YYYY-MM-DD"), so the same rules run on the server and, in the demo, in the browser.

export const PROJECT_COLORS = [
  "navy",
  "green",
  "amber",
  "red",
  "purple",
  "teal",
  "pink",
  "gray",
] as const;
export type ProjectColor = (typeof PROJECT_COLORS)[number];

export type Project = {
  id: string;
  code: string;
  name: string;
  color: ProjectColor;
  /** Only the starting value of a new entry: each entry has its own. */
  billable: boolean;
  notes: string;
  archived: boolean;
  /** Creates the next billing period when the last one ends. */
  autoPeriods: boolean;
};

export type Period = {
  id: string;
  projectId: string;
  start: string;
  /** Included in the period. */
  end: string;
  rateCents: number;
  /** Hours planned for the period, in minutes. */
  plannedMinutes: number | null;
  invoiced: boolean;
  /**
   * Day of the month the monthly periods start on. A series that starts on the 31st goes through
   * February without sliding to the 28th for good.
   */
  anchorDay: number;
};

export type Entry = {
  id: string;
  projectId: string;
  description: string;
  billable: boolean;
  startedAt: string;
  endedAt: string;
  /** The day it was worked, in `timeZone`. Decides the billing period. */
  day: string;
  /** Time zone it was recorded in: changing yours later moves no past entry to another day. */
  timeZone: string;
  /** Price per hour stored with the entry. */
  rateCents: number;
};

export type Timer = {
  projectId: string;
  description: string;
  billable: boolean;
  startedAt: string;
  timeZone: string;
};

export type State = {
  timeZone: string;
  projects: Project[];
  periods: Period[];
  /** Only the entries the command needs (see `entriesNeeded`). */
  entries: Entry[];
  timer: Timer | null;
};
