"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLocale, useTranslations } from "next-intl";
import { notify } from "@/components/common/toaster";
import type { Answers, Api, Base, CommandResult, Query } from "@/core/api";
import type { ScreenCommand } from "@/core/commands";
import { today } from "@/core/dates";
import type { Project } from "@/core/types";
import { clockOffset } from "@/lib/clock";
import { dayText, decimalHours, euros } from "@/lib/format/hours";
import { SignedOut } from "@/lib/server-api";

type App = {
  api: Api;
  base: Base;
  /** Today, in the person's time zone and by the server's clock. */
  day: string;
  now: () => number;
  /** Goes up after each change: whoever shows hours asks for them again. */
  version: number;
  project: (id: string) => Project | undefined;
  /** Runs a command and refreshes the screen. The form shows the error. */
  run: (command: ScreenCommand) => Promise<CommandResult>;
  /** The same, with a notice saying how it went. `unchanged`: when it had been done before. */
  act: (command: ScreenCommand, done?: string, unchanged?: string) => Promise<CommandResult>;
  /** The newest `base`, also before the screen is drawn again. */
  latest: () => Base;
  /** Asks for everything again. */
  refresh: () => Promise<void>;
  signedOut: () => void;
};

const Context = createContext<App | null>(null);

export function useApp() {
  const app = useContext(Context);
  if (!app) throw new Error("useApp outside AppProvider");
  return app;
}

export function AppProvider({
  api,
  initial,
  onSignedOut,
  children,
}: {
  api: Api;
  initial: Base;
  onSignedOut: () => void;
  children: React.ReactNode;
}) {
  const [base, setBase] = useState(initial);
  const newest = useRef(initial);
  const latest = useCallback(() => newest.current, []);
  const [version, setVersion] = useState(0);
  // Difference between the server's clock and this device's.
  const offset = useRef<number | null>(null);
  // The page's own clock is only a first guess: it is already late by the time it gets here.
  const measured = useRef(false);
  const requests = useRef({ sent: 0, shown: 0 });
  const now = useCallback(() => Date.now() + (offset.current ?? 0), []);
  const [day, setDay] = useState(() => today(initial.now, initial.timeZone));
  const errorText = useErrorText();

  const refresh = useCallback(async () => {
    const mine = ++requests.current.sent;
    try {
      const asked = Date.now();
      const next = await api.query({ type: "base" });
      // A slow answer never takes the place of a newer one.
      if (mine < requests.current.shown) return;
      requests.current.shown = mine;
      const known = measured.current ? offset.current : null;
      const server = Date.parse(next.now);
      offset.current = clockOffset(known, { asked, answered: Date.now(), server });
      measured.current = true;
      newest.current = next;
      setBase(next);
      setDay(today(next.now, next.timeZone));
      setVersion((v) => v + 1);
    } catch (error) {
      if (error instanceof SignedOut) onSignedOut();
    }
  }, [api, onSignedOut]);

  // What came with the page may be old (the browser's "back"), and so may its clock.
  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    offset.current ??= Date.parse(initial.now) - Date.now();
    // Back to this window: another device may have changed something, or the day may be another.
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = setInterval(() => setDay(today(now(), base.timeZone)), 30_000);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [initial.now, base.timeZone, now, refresh]);

  const value = useMemo<App>(() => {
    const run = async (command: ScreenCommand) => {
      const result = await api.run(command);
      if (result.ok || OUTDATED.includes(result.error)) await refresh();
      else if (result.error === "signedOut") onSignedOut();
      // It may have been saved, with only the answer lost: the screen shows what is there. Without
      // waiting, because this may take as long as the command did.
      else if (result.error === "offline") void refresh();
      return result;
    };
    const projects = new Map(base.projects.map((p) => [p.id, p]));
    return {
      api,
      base,
      day,
      now,
      version,
      run,
      latest,
      refresh,
      project: (id) => projects.get(id),
      signedOut: onSignedOut,
      act: async (command, done, unchanged) => {
        const result = await run(command);
        if (!result.ok) notify("error", errorText(result));
        else if (result.unchanged && unchanged) notify("error", unchanged);
        else if (done) notify("done", done);
        return result;
      },
    };
  }, [api, base, day, now, version, latest, refresh, onSignedOut, errorText]);

  return <Context value={value}>{children}</Context>;
}

/** Refused because this screen is behind another tab or device. */
const OUTDATED: string[] = [
  "notFound",
  "noTimer",
  "formOutdated",
  "valuesChanged",
  "priceChanged",
  "timerChanged",
  "timerRunning",
  "alreadySaved",
];

/** Text of a refused command, with the dates of the period in the way. */
export function useErrorText() {
  const t = useTranslations("Errors");
  const locale = useLocale();
  return useCallback(
    (result: Extract<CommandResult, { ok: false }>) =>
      t(result.error, {
        start: result.conflict ? dayText(result.conflict.start, "withYear", locale) : "",
        end: result.conflict ? dayText(result.conflict.end, "withYear", locale) : "",
      }),
    [t, locale],
  );
}

/** Asks for hours again when the question or the hours change. Keeps the last answer meanwhile. */
export function useQuery<T extends Query["type"]>(
  query: Extract<Query, { type: T }> | null,
): { data: Answers[T] | undefined; failed: boolean; retry: () => void } {
  const { api, version, signedOut } = useApp();
  const key = JSON.stringify(query);
  const [state, setState] = useState<{ key: string; data?: Answers[T]; failed: boolean }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (key === "null") return;
    let current = true;
    api
      .query(JSON.parse(key) as Extract<Query, { type: T }>)
      // A late answer to a previous question is ignored.
      .then((data) => current && setState({ key, data, failed: false }))
      .catch((error) => {
        if (!current) return;
        if (error instanceof SignedOut) signedOut();
        else setState((s) => ({ ...(s?.key === key ? s : { key }), failed: true }));
      });
    return () => {
      current = false;
    };
  }, [api, key, version, attempt, signedOut]);

  const mine = state?.key === key ? state : undefined;
  return {
    data: mine?.data,
    failed: mine?.failed ?? false,
    retry: () => setAttempt((n) => n + 1),
  };
}

/** Money and days in the language of the page. */
export function useFormat() {
  const locale = useLocale();
  const t = useTranslations("Common");
  return useMemo(
    () => ({
      locale,
      money: (cents: number) => euros(cents, locale),
      hours: (hundredths: number) => decimalHours(hundredths, locale),
      price: (cents: number) => t("perHour", { price: euros(cents, locale) }),
      day: (day: string, style: Parameters<typeof dayText>[1] = "short") =>
        dayText(day, style, locale),
      /** "21 nov a 20 dez"; with the years when none of them is `year`. */
      range: ({ start, end }: { start: string; end: string }, year?: string) => {
        const style =
          year && (start.startsWith(year) || end.startsWith(year)) ? "short" : "withYear";
        return t("range", {
          start: dayText(start, style, locale),
          end: dayText(end, style, locale),
        });
      },
    }),
    [locale, t],
  );
}
