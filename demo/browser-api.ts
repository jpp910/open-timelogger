import type { Answers, Api, Query } from "@/core/api";
import { periodCsv } from "@/core/csv";
import { today } from "@/core/dates";
import { apply, isEmpty, run } from "@/core/engine";
import { sampleState } from "@/core/sample";
import type { State } from "@/core/types";
import { byTime, projectSummary } from "@/core/views";
import type { Command } from "@/core/commands";

// The demo's "server": the same rules (core/), with everything in this browser's storage.

const KEY = "time-logger-demo";

/** `changed`: the visitor did something. Until then, the samples follow the calendar. */
type Saved = { version: 1; day: string; changed: boolean; state: State };

export type Options = {
  storage: Pick<Storage, "getItem" | "setItem"> | null;
  timeZone: string;
  language: () => "pt" | "en";
  now?: () => Date;
};

export function browserApi({ storage, timeZone, language, now = () => new Date() }: Options) {
  let memory: Saved | null = null;

  const samples = (): Saved => {
    const iso = now().toISOString();
    return {
      version: 1,
      day: today(iso, timeZone),
      changed: false,
      state: sampleState(iso, timeZone, language()),
    };
  };
  const save = (saved: Saved) => {
    memory = saved;
    try {
      storage?.setItem(KEY, JSON.stringify(saved));
    } catch {
      // No space or no permission: it lasts until the page is closed.
    }
  };
  const load = (): Saved => {
    // Always from the storage: another tab may have changed it.
    let saved = memory;
    try {
      const text = storage?.getItem(KEY);
      if (text) saved = JSON.parse(text) as Saved;
    } catch {
      saved = memory;
    }
    const usable = saved?.version === 1 && Array.isArray(saved.state?.entries);
    if (saved && usable && (saved.changed || saved.day === today(now().toISOString(), timeZone))) {
      return saved;
    }
    const fresh = samples();
    save(fresh);
    return fresh;
  };

  const execute = (command: Command, preview = false, byVisitor = true) => {
    const saved = load();
    const env = { now: now().toISOString(), newId: () => crypto.randomUUID() };
    const result = run(saved.state, command, env);
    if (!result.ok) return result;
    if (!preview && !isEmpty(result.changes)) {
      save({
        ...saved,
        changed: saved.changed || byVisitor,
        state: apply(saved.state, result.changes),
      });
    }
    return {
      ok: true as const,
      ...(result.effect && { effect: result.effect }),
      ...(isEmpty(result.changes) && { unchanged: true as const }),
    };
  };

  const answer = (query: Query): Answers[Query["type"]] => {
    if (query.type === "base") {
      execute({ type: "periods.ensure" }, false, false);
      const { entries: _entries, ...base } = load().state;
      return { ...base, now: now().toISOString() };
    }
    const { projects, periods, entries } = load().state;
    if (query.type === "entries") {
      return entries
        .filter((e) => query.from <= e.day && e.day <= query.to)
        .filter((e) => !query.projectId || e.projectId === query.projectId)
        .sort(byTime);
    }
    if (query.type === "summary") {
      return projectSummary(
        query.projectId,
        periods,
        entries.filter((e) => e.projectId === query.projectId),
      );
    }
    const period = periods.find((p) => p.id === query.periodId);
    const project = projects.find((p) => p.id === period?.projectId);
    if (!period || !project) throw new Error("period not found");
    const inside = entries
      .filter((e) => e.projectId === project.id && period.start <= e.day && e.day <= period.end)
      .sort(byTime);
    return periodCsv(project, period, inside, query.language);
  };

  const api: Api = {
    query: async <T extends Query["type"]>(query: Extract<Query, { type: T }>) =>
      answer(query) as Answers[T],
    run: async (command, preview) => execute(command, preview),
  };
  return {
    api,
    base: () => answer({ type: "base" }) as Answers["base"],
    reset: () => save(samples()),
  };
}
