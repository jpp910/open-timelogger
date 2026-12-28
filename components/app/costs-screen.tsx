"use client";

import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { notify } from "@/components/common/toaster";
import { Button } from "@/components/ui/button";
import { addDays, dayOfMonth, isDay, startOfMonth } from "@/core/dates";
import { totals } from "@/core/money";
import { periodOn, periodsOf } from "@/core/periods";
import type { Entry, Period, Project } from "@/core/types";
import { byProject, dayBars, daysWorked, hourBars, otherPriced, rangeOf } from "@/core/views";
import { Link } from "@/i18n/navigation";
import { duration } from "@/lib/format/hours";
import { saveFile } from "@/lib/save-file";
import { useSearch } from "@/lib/use-search";
import { cn } from "@/lib/utils";
import { OutsideHours } from "./outside";
import { type Column, HoursChart, Legend, WeekTable } from "./chart";
import { EntryDialog } from "./entry-dialog";
import { EntryList } from "./entry-list";
import {
  Card,
  colorOf,
  Figure,
  Loading,
  LoadFailed,
  Num,
  ProjectSelect,
  Screen,
  Swatch,
  Tag,
} from "./parts";
import { PeriodDialog } from "./period-dialog";
import { useApp, useFormat, useQuery } from "./provider";

const VIEWS = ["day", "week", "month", "billing"] as const;
type View = (typeof VIEWS)[number];

const VIEW_KEY = "timelogger-view";

function useLastView() {
  const stored = useSyncExternalStore(
    () => () => {},
    () => {
      try {
        return localStorage.getItem(VIEW_KEY);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const save = (view: View) => {
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {
      // Storage blocked: the week comes first again next time.
    }
  };
  return [VIEWS.find((v) => v === stored) ?? "week", save] as const;
}

/** What the hours are worth, by day, week, month or billing period. */
export function CostsScreen() {
  const t = useTranslations("Costs");
  const { base } = useApp();
  const [search, change] = useSearch();
  // The address says which; without it, the last one used on this device.
  const [last, setLast] = useLastView();
  const view = VIEWS.find((v) => v === search.get("view")) ?? last;
  return (
    <Screen title={t("title")}>
      <div
        role="group"
        aria-label={t("view")}
        className="grid grid-cols-4 gap-1 rounded-full bg-secondary p-1 md:max-w-md"
      >
        {VIEWS.map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={v === view}
            onClick={() => {
              setLast(v);
              change({ view: v });
            }}
            className={cn(
              "h-10 rounded-full font-medium text-muted-foreground transition-colors duration-(--duration-fast) outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              v === view && "bg-card font-bold text-primary shadow-sm",
            )}
          >
            {t(`views.${v}`)}
          </button>
        ))}
      </div>
      {base.projects.length === 0 ? (
        <p className="py-6 text-center text-muted-foreground">{t("noProjects")}</p>
      ) : view === "billing" ? (
        <Billing />
      ) : (
        <Calendar view={view} />
      )}
    </Screen>
  );
}

function Stepper({
  title,
  onPrevious,
  onNext,
  onToday,
}: {
  title: string;
  onPrevious?: () => void;
  onNext?: () => void;
  onToday?: () => void;
}) {
  const t = useTranslations("Costs");
  const arrow = "size-11 bg-card";
  return (
    <div className="flex flex-wrap items-center gap-x-2 md:justify-start">
      <Button
        variant="outline"
        className={arrow}
        aria-label={t("previous")}
        disabled={!onPrevious}
        onClick={onPrevious}
      >
        <ChevronLeft aria-hidden className="size-5" strokeWidth={1.5} />
      </Button>
      <h2
        aria-live="polite"
        className="flex-1 text-center text-base font-semibold md:min-w-64 md:flex-none"
      >
        {title}
      </h2>
      <Button
        variant="outline"
        className={arrow}
        aria-label={t("next")}
        disabled={!onNext}
        onClick={onNext}
      >
        <ChevronRight aria-hidden className="size-5" strokeWidth={1.5} />
      </Button>
      {onToday && (
        <Button variant="ghost" className="h-11 px-3" onClick={onToday}>
          {t("today")}
        </Button>
      )}
    </div>
  );
}

/** Projects of these entries, in the order they were created (it never changes with a filter). */
function useProjectsOf(entries: Entry[]): Project[] {
  const { base } = useApp();
  const ids = new Set(entries.map((e) => e.projectId));
  return base.projects.filter((p) => ids.has(p.id));
}

function Calendar({ view }: { view: Exclude<View, "billing"> }) {
  const t = useTranslations("Costs");
  const app = useApp();
  const format = useFormat();
  const [search, change] = useSearch();
  const asked = search.get("day") ?? "";
  const day = isDay(asked) ? asked : app.day;
  const range = rangeOf(view, day);
  const { data, failed, retry } = useQuery({ type: "entries", ...range });
  const [open, setOpen] = useState<Entry | null>(null);
  const projects = useProjectsOf(data ?? []);

  const go = (to: string) => change({ day: to === app.day ? null : to }, { replace: true });
  const next = addDays(range.to, 1);
  const title =
    view === "day"
      ? format.day(day, "long")
      : view === "month"
        ? format.day(day, "month")
        : format.range({ start: range.from, end: range.to }, app.day.slice(0, 4));
  const stepper = (
    <Stepper
      title={title}
      onPrevious={() => {
        const before = addDays(range.from, -1);
        go(
          view === "month" ? startOfMonth(before) : view === "week" ? addDays(before, -6) : before,
        );
      }}
      onNext={next <= app.day ? () => go(next) : undefined}
      onToday={range.from <= app.day && app.day <= range.to ? undefined : () => go(app.day)}
    />
  );
  if (!data)
    return (
      <>
        {stepper}
        {failed ? <LoadFailed retry={retry} /> : <Loading />}
      </>
    );

  const sum = totals(data);
  const order = app.base.projects.map((p) => p.id);
  const columns: Column[] =
    view === "day"
      ? hourBars(data, order).map((bar, h) => ({
          bar,
          tick: h % 3 === 0 ? `${bar.key}h` : "",
          name: `${bar.key}:00 – ${String(h + 1).padStart(2, "0")}:00`,
        }))
      : dayBars(data, range.from, range.to, order).map((bar) => ({
          bar,
          tick:
            view === "week"
              ? `${format.day(bar.key, "weekday")[0]!.toUpperCase()} ${dayOfMonth(bar.key)}`
              : dayOfMonth(bar.key) % 7 === 1
                ? String(dayOfMonth(bar.key))
                : "",
          name: `${format.day(bar.key, "weekday")}, ${format.day(bar.key)}`,
        }));
  const chartTitle = view === "day" ? t("perHour") : t("perDay");

  return (
    <>
      {stepper}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Figure big label={t("value")} value={format.money(sum.cents)} />
        <Figure label={t("billableHours")} value={duration(sum.billableMinutes)} />
        <Figure label={t("totalHours")} value={duration(sum.minutes)} />
      </div>
      {data.length === 0 ? (
        <p className="py-6 text-center text-muted-foreground">{t("empty")}</p>
      ) : (
        <>
          <Card className="p-4">
            <div className="mb-2 flex justify-between gap-2">
              <h3 className="font-medium">{chartTitle}</h3>
              {view !== "day" && (
                <span className="text-muted-foreground">
                  {t("daysWithHours", { count: daysWorked(data) })}
                </span>
              )}
            </div>
            <HoursChart
              title={chartTitle}
              columns={columns}
              projects={projects}
              values={view === "week"}
              max={
                view === "day"
                  ? Math.max(60, ...columns.map((c) => Math.ceil(c.bar.seconds / 60)))
                  : undefined
              }
            />
            {view === "week" && <WeekTable columns={columns} projects={projects} />}
            <Legend projects={projects} striped={sum.seconds > sum.billableSeconds} />
          </Card>
          <Shares entries={data} />
          {view === "day" && (
            <section className="flex flex-col gap-2 pt-2">
              <h3 className="px-1 font-medium">{t("entries")}</h3>
              <EntryList entries={data} onOpen={setOpen} />
              <p className="px-1 text-xs text-muted-foreground">{t("rounding")}</p>
            </section>
          )}
        </>
      )}
      {open && <EntryDialog entry={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function Shares({ entries }: { entries: Entry[] }) {
  const t = useTranslations("Costs");
  const common = useTranslations("Common");
  const { project } = useApp();
  const format = useFormat();
  return (
    <section className="flex flex-col gap-2 pt-2">
      <h3 className="px-1 font-medium">{t("byProject")}</h3>
      <Card>
        <ul className="divide-y">
          {byProject(entries).map((share) => {
            const p = project(share.projectId);
            if (!p) return null;
            const billable = share.billableSeconds > 0;
            return (
              <li key={p.id} className="flex flex-col gap-1.5 px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <Link
                    href={{ pathname: "/projects", query: { project: p.id } }}
                    className="flex min-w-0 items-center gap-2 font-medium underline-offset-4 hover:underline"
                  >
                    <Swatch color={p.color} striped={!billable} />
                    <span className="break-words">{p.name}</span>
                  </Link>
                  {billable ? (
                    <Num>{format.money(share.cents)}</Num>
                  ) : (
                    <Tag>{common("notBillable")}</Tag>
                  )}
                </div>
                <div className="flex justify-between gap-3 text-xs text-muted-foreground">
                  <Num>{duration(share.minutes)}</Num>
                  <span>{t("percent", { percent: share.percent })}</span>
                </div>
                <Progress percent={share.percent} color={colorOf(p.color)} />
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}

const Progress = ({ percent, color }: { percent: number; color: string }) => (
  <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted">
    <div
      className="h-full rounded-full"
      style={{ width: `${Math.min(100, percent)}%`, background: color }}
    />
  </div>
);

function Billing() {
  const app = useApp();
  const [search, change] = useSearch();
  const { base, day } = app;
  const asked = base.periods.find((p) => p.id === search.get("period"));
  const fallback = base.projects.find((p) => !p.archived && p.billable) ?? base.projects[0]!;
  const projectId = asked?.projectId ?? app.project(search.get("project") ?? "")?.id ?? fallback.id;
  const periods = periodsOf(base.periods, projectId);
  const period =
    asked ??
    periodOn(periods, projectId, day) ??
    periods.filter((p) => p.end < day).at(-1) ??
    periods[0];
  const index = periods.findIndex((p) => p.id === period?.id);
  const select = (p?: Period) =>
    p && (() => change({ period: p.id, project: null }, { replace: true }));
  const projects = useTranslations("Hours");
  const { data: summary } = useQuery({ type: "summary", projectId });
  return (
    <>
      <ProjectSelect
        all
        aria-label={projects("project")}
        className="bg-card md:max-w-md"
        value={projectId}
        onChange={(id) => change({ project: id, period: null }, { replace: true })}
      />
      {period && (
        <PeriodView
          key={period.id}
          period={period}
          onPrevious={select(periods[index - 1])}
          onNext={select(periods[index + 1])}
        />
      )}
      <OutsideHours outside={summary?.outside} />
    </>
  );
}

const FEW = 5;

function PeriodView({
  period,
  onPrevious,
  onNext,
}: {
  period: Period;
  onPrevious?: () => void;
  onNext?: () => void;
}) {
  const t = useTranslations("Costs");
  const p = useTranslations("Periods");
  const common = useTranslations("Common");
  const app = useApp();
  const format = useFormat();
  const { data, failed, retry } = useQuery({
    type: "entries",
    from: period.start,
    to: period.end,
    projectId: period.projectId,
  });
  const [all, setAll] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [open, setOpen] = useState<Entry | null>(null);
  const projects = useProjectsOf(data ?? []);

  const head = (
    <>
      <Stepper
        title={format.range(period, app.day.slice(0, 4))}
        onPrevious={onPrevious}
        onNext={onNext}
      />
      <div className="-my-2 flex min-h-11 flex-wrap items-center justify-between gap-x-4 px-1 md:justify-start">
        <span className="flex items-center gap-2 text-muted-foreground">
          {t("priceInPeriod", { price: format.price(period.rateCents) })}
          {period.invoiced && (
            <Tag className="bg-green-tint text-success-strong">{p("invoiced")}</Tag>
          )}
        </span>
        {!period.invoiced && (
          <Button
            variant="link"
            className="h-11 px-0 font-semibold"
            onClick={() => setAdjusting(true)}
          >
            {t("adjust")}
          </Button>
        )}
      </div>
    </>
  );
  if (!data)
    return (
      <>
        {head}
        {failed ? <LoadFailed retry={retry} /> : <Loading />}
      </>
    );

  const sum = totals(data);
  const bars = dayBars(data, period.start, period.end, [period.projectId]);
  // About five dates under the axis, whatever the length of the period.
  const every = Math.max(1, Math.ceil(bars.length / 5));
  const columns = bars.map((bar, i) => ({
    bar,
    tick: i % every === 0 && (i === 0 || bars.length - i > every / 2) ? format.day(bar.key) : "",
    name: `${format.day(bar.key, "weekday")}, ${format.day(bar.key)}`,
  }));
  const otherPrice = otherPriced(data, period);

  const planned = period.plannedMinutes && (
    <Planned used={sum.minutes} planned={period.plannedMinutes} />
  );

  const download = async () => {
    setExporting(true);
    try {
      const file = await app.api.query({
        type: "csv",
        periodId: period.id,
        language: format.locale,
      });
      saveFile(file.filename, file.text, "text/csv");
      // The file always has the current hours: the screen catches up, and says so.
      if (file.cents !== sum.cents || file.minutes !== sum.minutes) {
        await app.refresh();
        notify("error", t("exportNewer", { value: format.money(file.cents) }));
      }
    } catch {
      notify("error", common("loadFailed"));
    }
    setExporting(false);
  };

  return (
    <>
      {head}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Figure
          big
          label={period.invoiced ? t("invoiced") : t("toInvoice")}
          value={format.money(sum.cents)}
        />
        <Figure
          label={t("billableHours")}
          value={duration(sum.billableMinutes)}
          note={format.hours(sum.hundredths)}
        />
        <Figure label={t("daysWorked")} value={daysWorked(data)} />
      </div>
      {otherPrice > 0 && (
        <p className="px-1 text-warning">{p("otherPrice", { count: otherPrice })}</p>
      )}
      {data.length === 0 ? (
        <>
          {planned}
          <p className="py-6 text-center text-muted-foreground">{t("empty")}</p>
        </>
      ) : (
        <>
          <Card className="p-4">
            <h3 className="mb-2 font-medium">{t("perDay")}</h3>
            <HoursChart title={t("perDay")} columns={columns} projects={projects} />
            <Legend projects={projects} striped={sum.seconds > sum.billableSeconds} />
          </Card>
          {planned}
          <section className="flex flex-col gap-2 pt-2">
            <div className="flex min-h-11 items-center justify-between px-1">
              <h3 className="font-medium">{t("entries")}</h3>
              {!all && data.length > FEW && (
                <Button
                  variant="link"
                  className="h-11 px-0 font-semibold"
                  onClick={() => setAll(true)}
                >
                  {t("seeAll", { count: data.length })}
                </Button>
              )}
            </div>
            <EntryList showDay entries={all ? data : data.slice(-FEW)} onOpen={setOpen} />
            <p className="px-1 text-xs text-muted-foreground">{t("rounding")}</p>
          </section>
          <Button
            className="h-12 gap-2 text-[15px] md:self-start"
            disabled={exporting}
            onClick={() => void download()}
          >
            <Download aria-hidden strokeWidth={2} />
            {exporting ? t("exporting") : t("export")}
          </Button>
        </>
      )}
      {adjusting && (
        <PeriodDialog
          projectId={period.projectId}
          period={period}
          otherPrice={otherPrice}
          onClose={() => setAdjusting(false)}
        />
      )}
      {open && <EntryDialog entry={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function Planned({ used, planned }: { used: number; planned: number }) {
  const t = useTranslations("Costs");
  const percent = Math.round((used / planned) * 100);
  const over = used > planned;
  return (
    <Card className="flex flex-col gap-2 p-4">
      <div className="flex justify-between gap-3">
        <h3 className="font-medium">{t("planned")}</h3>
        <Num>{t("plannedOf", { used: duration(used), planned: duration(planned) })}</Num>
      </div>
      <Progress percent={percent} color={over ? "var(--warning)" : "var(--primary)"} />
      <p className={cn("text-xs", over ? "text-warning" : "text-muted-foreground")}>
        {over
          ? t("plannedOver", { percent, over: duration(used - planned) })
          : t("plannedLeft", { percent, left: duration(planned - used) })}
      </p>
    </Card>
  );
}
