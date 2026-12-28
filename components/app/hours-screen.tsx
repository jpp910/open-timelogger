"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { addDays } from "@/core/dates";
import { totals } from "@/core/money";
import type { Entry } from "@/core/types";
import { duration } from "@/lib/format/hours";
import { EntryDialog } from "./entry-dialog";
import { EntryList } from "./entry-list";
import { Card, Loading, LoadFailed, Num, Screen } from "./parts";
import { ProjectDialog } from "./project-dialog";
import { useApp, useFormat, useQuery } from "./provider";
import { TimerCard } from "./timer";

const STEP = 14;

/** Stopwatch and the hours of the last days. */
export function HoursScreen() {
  const t = useTranslations("Hours");
  const projects = useTranslations("Projects");
  const app = useApp();
  const format = useFormat();
  const [days, setDays] = useState(STEP);
  const [dialog, setDialog] = useState<{ entry?: Entry } | null>(null);
  const [creating, setCreating] = useState(false);
  // A day ahead: entries written in another time zone may already be tomorrow.
  const { data, failed, retry } = useQuery({
    type: "entries",
    from: addDays(app.day, 1 - days),
    to: addDays(app.day, 1),
  });
  // While more days load, what was there stays.
  const [shown, setShown] = useState(data);
  if (data && data !== shown) setShown(data);

  if (!app.base.projects.length) {
    return (
      <Screen title={t("title")}>
        <Card className="flex flex-col items-start gap-3 p-6">
          <h2 className="text-xl font-semibold">{t("firstTitle")}</h2>
          <p className="text-muted-foreground">{t("firstText")}</p>
          <Button className="h-11" onClick={() => setCreating(true)}>
            {projects("new")}
          </Button>
        </Card>
        {creating && <ProjectDialog onClose={() => setCreating(false)} />}
      </Screen>
    );
  }

  const byDay = new Map<string, Entry[]>();
  for (const e of shown ?? []) byDay.set(e.day, [...(byDay.get(e.day) ?? []), e]);
  const dayName = (day: string) =>
    day === app.day
      ? t("today")
      : day === addDays(app.day, -1)
        ? t("yesterday")
        : format.day(day, "long");
  const active = app.base.projects.some((p) => !p.archived);
  const last = shown?.at(-1)?.projectId;

  return (
    <Screen
      title={t("title")}
      action={
        active && (
          <Button
            variant="outline"
            className="h-11 gap-2 bg-card px-5"
            onClick={() => setDialog({})}
          >
            <Plus aria-hidden strokeWidth={1.5} />
            {t("add")}
          </Button>
        )
      }
    >
      {active ? (
        <TimerCard lastProjectId={last} />
      ) : (
        <p className="px-1 text-muted-foreground">{t("allArchived")}</p>
      )}
      {failed && <LoadFailed retry={retry} />}
      {!shown && !failed && <Loading />}
      {shown && byDay.size === 0 && (
        <p className="py-6 text-center text-muted-foreground">{t("empty")}</p>
      )}
      {[...byDay].toReversed().map(([day, entries]) => (
        <section key={day} aria-label={dayName(day)} className="flex flex-col gap-2 pt-2">
          <div className="flex items-baseline justify-between px-1">
            <h2 className="font-medium">{dayName(day)}</h2>
            <Num className="text-muted-foreground">{duration(totals(entries).minutes)}</Num>
          </div>
          <EntryList entries={entries} onOpen={(entry) => setDialog({ entry })} />
        </section>
      ))}
      {shown && (
        <Button
          variant="ghost"
          className="h-11 self-center px-5"
          disabled={!data}
          onClick={() => setDays(days + STEP)}
        >
          {t("more")}
        </Button>
      )}
      {dialog && (
        <EntryDialog entry={dialog.entry} projectId={last} onClose={() => setDialog(null)} />
      )}
    </Screen>
  );
}
