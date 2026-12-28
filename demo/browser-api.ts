import type { Answers, Api, Query } from "@/core/api";
import { today } from "@/core/dates";
import { sampleState } from "@/core/sample";
import type { State } from "@/core/types";
import { answerFrom, runOn } from "@/core/whole-state";
import type { Command } from "@/core/commands";

// The demo's "server": the same rules (core/), with everything in this browser's storage.

const KEY = "timelogger-demo";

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
    const { result, state } = runOn(saved.state, command, now().toISOString());
    if (state && !preview) save({ ...saved, changed: saved.changed || byVisitor, state });
    return result;
  };

  const answer = (query: Query): Answers[Query["type"]] => {
    if (query.type === "base") execute({ type: "periods.ensure" }, false, false);
    const found = answerFrom(load().state, query, now().toISOString());
    if (!found) throw new Error("not found");
    return found;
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
