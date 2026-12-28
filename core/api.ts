import * as z from "zod";
import type { Command } from "./commands";
import { isDay } from "./dates";
import type { EngineError, PeriodEffect } from "./engine";
import type { Entry, Period, Project, Timer } from "./types";
import type { ProjectSummary } from "./views";

// What the screens ask for. In the app it goes to the server; in the demo it is answered in the
// browser.

const day = z.string().refine(isDay);
const id = z.string().min(1).max(64);

export const querySchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("base") }),
  z.object({
    type: z.literal("entries"),
    from: day,
    to: day,
    projectId: id.optional(),
  }),
  z.object({ type: z.literal("summary"), projectId: id }),
  z.object({ type: z.literal("csv"), periodId: id, language: z.enum(["pt", "en"]) }),
]);
export type Query = z.infer<typeof querySchema>;

export type Base = {
  timeZone: string;
  projects: Project[];
  periods: Period[];
  timer: Timer | null;
  /** The clock that counts is the server's. */
  now: string;
};

export type Answers = {
  base: Base;
  entries: Entry[];
  summary: ProjectSummary;
  /** With the total, to compare with the one on screen. */
  csv: { filename: string; text: string; minutes: number; cents: number };
};

export type CommandResult =
  /** `unchanged`: it was done already, so nothing was saved now. */
  | { ok: true; effect?: PeriodEffect; unchanged?: true }
  | {
      ok: false;
      error: EngineError | "invalidInput" | "signedOut" | "offline";
      conflict?: { start: string; end: string };
    };

export type Api = {
  query<T extends Query["type"]>(query: Extract<Query, { type: T }>): Promise<Answers[T]>;
  /** `preview`: says what would change, without changing it. */
  run(command: Command, preview?: boolean): Promise<CommandResult>;
};
