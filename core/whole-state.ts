import type { Answers, CommandResult, Query } from "./api";
import type { Command } from "./commands";
import { periodCsv } from "./csv";
import { apply, isEmpty, run } from "./engine";
import type { State } from "./types";
import { byTime, projectSummary } from "./views";

// The app without a database: everything in one `State` (the demo, in the browser; the PC edition,
// in a file). Nothing here saves: whoever calls does it.

/** Runs a command. `state` comes only when there is something new to save. */
export function runOn(
  state: State,
  command: Command,
  now: string,
): { result: CommandResult; state?: State } {
  const done = run(state, command, { now, newId: () => crypto.randomUUID() });
  if (!done.ok) return { result: done };
  const unchanged = isEmpty(done.changes);
  return {
    result: {
      ok: true,
      ...(done.effect && { effect: done.effect }),
      ...(unchanged && { unchanged }),
    },
    ...(!unchanged && { state: apply(state, done.changes) }),
  };
}

/** `null`: what was asked for is not there. */
export function answerFrom(state: State, query: Query, now: string): Answers[Query["type"]] | null {
  const { entries, ...base } = state;
  if (query.type === "base") return { ...base, now };
  if (query.type === "entries") {
    return entries
      .filter((e) => query.from <= e.day && e.day <= query.to)
      .filter((e) => !query.projectId || e.projectId === query.projectId)
      .sort(byTime);
  }
  if (query.type === "summary") {
    if (!base.projects.some((p) => p.id === query.projectId)) return null;
    return projectSummary(
      query.projectId,
      base.periods,
      entries.filter((e) => e.projectId === query.projectId),
    );
  }
  const period = base.periods.find((p) => p.id === query.periodId);
  const project = base.projects.find((p) => p.id === period?.projectId);
  if (!period || !project) return null;
  const inside = entries
    .filter((e) => e.projectId === project.id && period.start <= e.day && e.day <= period.end)
    .sort(byTime);
  return periodCsv(project, period, inside, query.language);
}
