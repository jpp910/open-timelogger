"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { Timer } from "@/core/types";
import { duration } from "@/lib/format/hours";
import { useApp } from "./provider";

type Fields = Pick<Timer, "projectId" | "description" | "billable">;
type Key = keyof Fields;
/** What this screen changed and is not saved yet: the new value, and the one it started from. */
type Edits = { [K in Key]?: { value: Fields[K]; from: Fields[K] } };

type RunningTimer = {
  /** The timer as this screen shows it, with the changes still being saved. */
  timer: Timer | null;
  edit: (change: Partial<Fields>) => void;
  save: () => Promise<void>;
  stop: (seconds: number | null) => Promise<void>;
  discard: () => Promise<void>;
  /** Being stopped or discarded: nothing else can be changed. */
  ending: boolean;
};

const Context = createContext<RunningTimer | null>(null);

export function useRunningTimer() {
  const value = useContext(Context);
  if (!value) throw new Error("useRunningTimer outside RunningTimerProvider");
  return value;
}

const KEYS: Key[] = ["projectId", "description", "billable"];
const clean = (value: string | boolean) => (typeof value === "string" ? value.trim() : value);

function shownTimer(timer: Timer | null, edits: Edits): Timer | null {
  if (!timer) return null;
  const changed = KEYS.flatMap((key) => (edits[key] ? [[key, edits[key].value]] : []));
  return { ...timer, ...Object.fromEntries(changed) };
}

/**
 * The running timer, the same for every screen and for the bar at the top. Requests about it go one
 * at a time. Stopping sends everything on screen in the same request: the entry gets exactly what
 * was shown, or the timer keeps running and the screen says why.
 */
export function RunningTimerProvider({ children }: { children: React.ReactNode }) {
  const { base, act, latest, now } = useApp();
  const t = useTranslations("Hours");
  const startedAt = base.timer?.startedAt;
  // By timer: what was being written in one never passes to another.
  const [edits, setEdits] = useState<{ of?: string; fields: Edits }>({ fields: {} });
  const current = useRef(edits);
  const [ending, setEnding] = useState(false);
  const queue = useRef<Promise<boolean> | null>(null);

  const change = useCallback((of: string | undefined, next: (fields: Edits) => Edits) => {
    const { of: before, fields } = current.current;
    current.current = { of, fields: next(before === of ? fields : {}) };
    setEdits(current.current);
  }, []);

  const value = useMemo<RunningTimer>(() => {
    const editsOf = (of: string) => (current.current.of === of ? current.current.fields : {});

    /** One request at a time. `false` if this one, or one it waited for, was not saved. */
    const next = (send: (before: boolean) => Promise<boolean>) => {
      const job = (queue.current ?? Promise.resolve(true)).then(send).catch(() => false);
      queue.current = job;
      void job.then(() => {
        if (queue.current === job) queue.current = null;
      });
      return job;
    };

    /** What goes in a request: the values on screen and the ones they started from. */
    const request = (of: string, all: boolean) => {
      const timer = latest().timer;
      const fields = editsOf(of);
      const values: Record<string, string | boolean> = {};
      const was: Record<string, string | boolean> = { startedAt: of };
      for (const key of KEYS) {
        const edit = fields[key];
        if (edit && (all || clean(edit.value) !== edit.from)) {
          values[key] = clean(edit.value);
          was[key] = edit.from;
        } else if (!edit && all && timer) {
          values[key] = timer[key];
          was[key] = timer[key];
        }
      }
      return { values: values as Partial<Fields>, was };
    };

    /** Refused: the newest values take the place of these. No connection: they stay, to try again. */
    const failed = (of: string, error: string) => {
      if (error !== "offline" && error !== "signedOut") change(of, () => ({}));
      return false;
    };

    const save = async () => {
      if (!startedAt) return;
      await next(async (before) => {
        if (latest().timer?.startedAt !== startedAt) return before;
        const { values, was } = request(startedAt, false);
        if (Object.keys(values).length > 0) {
          const result = await act({ type: "timer.update", ...values, was });
          if (!result.ok) return failed(startedAt, result.error);
        }
        // More may have been changed while this was being saved: it counts from here.
        change(startedAt, (fields) => {
          const left: Record<string, unknown> = {};
          for (const key of KEYS) {
            const edit = fields[key];
            if (!edit) continue;
            const from = values[key] ?? edit.from;
            if (clean(edit.value) !== from) left[key] = { value: edit.value, from };
          }
          return left as Edits;
        });
        return before;
      });
    };

    const end = async (send: (before: boolean) => Promise<boolean>) => {
      setEnding(true);
      await next(send);
      setEnding(false);
    };

    return {
      timer: shownTimer(base.timer, startedAt ? (edits.of === startedAt ? edits.fields : {}) : {}),
      ending,
      save,
      edit: (values) => {
        const { timer } = latest();
        if (!timer) return;
        change(timer.startedAt, (fields) => {
          const all: Record<string, unknown> = { ...fields };
          for (const key of Object.keys(values) as Key[]) {
            all[key] = { value: values[key], from: fields[key]?.from ?? timer[key] };
          }
          return all as Edits;
        });
      },
      stop: async (seconds) => {
        if (!startedAt || ending) return;
        // Now, and not when the request goes or arrives: the connection may be slow.
        const pressedAt = new Date(now()).toISOString();
        await end(async (before) => {
          // A change made just before was not saved: the person has to see it first.
          if (!before) return false;
          const { values, was } = request(startedAt, true);
          const text = t("stopped", { duration: duration(Math.floor((seconds ?? 0) / 60)) });
          const result = await act(
            { type: "timer.stop", startedAt, pressedAt, ...values, was },
            text,
            t("stoppedBefore"),
          );
          return result.ok || failed(startedAt, result.error);
        });
      },
      discard: async () => {
        if (!startedAt || ending) return;
        await end(async () => (await act({ type: "timer.discard", startedAt })).ok);
      },
    };
  }, [base.timer, startedAt, edits, ending, act, latest, now, change, t]);

  return <Context value={value}>{children}</Context>;
}
