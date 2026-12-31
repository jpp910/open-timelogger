"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, ChevronRight, EllipsisVertical, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Link } from "@/i18n/navigation";
import { daysBetween } from "@/core/dates";
import { periodOn, periodsOf } from "@/core/periods";
import type { Period, Project } from "@/core/types";
import type { PeriodTotals, ProjectSummary } from "@/core/views";
import { duration } from "@/lib/format/hours";
import { useSearch } from "@/lib/use-search";
import { Card, Confirm, Figure, Loading, LoadFailed, Num, Screen, Swatch, Tag } from "./parts";
import { PeriodDialog } from "./period-dialog";
import { OutsideHours } from "./outside";
import { ProjectDialog } from "./project-dialog";
import { useApp, useFormat, useQuery } from "./provider";

export function ProjectsScreen() {
  const [search] = useSearch();
  const { project } = useApp();
  const open = project(search.get("project") ?? "");
  return open ? <ProjectDetail key={open.id} project={open} /> : <ProjectList />;
}

function ProjectList() {
  const t = useTranslations("Projects");
  const { base } = useApp();
  const [creating, setCreating] = useState(false);
  const active = base.projects.filter((p) => !p.archived);
  const archived = base.projects.filter((p) => p.archived);
  return (
    <Screen
      title={t("title")}
      action={
        <Button className="h-11 gap-2" onClick={() => setCreating(true)}>
          <Plus aria-hidden strokeWidth={2} />
          {t("new")}
        </Button>
      }
    >
      {active.length ? (
        <ProjectRows projects={active} />
      ) : (
        <p className="py-6 text-center text-muted-foreground">{t("empty")}</p>
      )}
      {archived.length > 0 && (
        <section className="flex flex-col gap-2 pt-4">
          <h2 className="px-1 font-medium">{t("archived")}</h2>
          <ProjectRows projects={archived} />
        </section>
      )}
      {creating && <ProjectDialog onClose={() => setCreating(false)} />}
    </Screen>
  );
}

function ProjectRows({ projects }: { projects: Project[] }) {
  const t = useTranslations("Projects");
  const { base, day } = useApp();
  const format = useFormat();
  const [, change] = useSearch();
  return (
    <Card className="overflow-hidden">
      <ul className="divide-y">
        {projects.map((p) => {
          const current = periodOn(base.periods, p.id, day);
          return (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => change({ project: p.id })}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:ring-inset"
              >
                <Swatch color={p.color} striped={!p.billable} className="size-3" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-medium break-words">{p.name}</span>
                  <Num className="truncate text-xs text-muted-foreground">
                    {p.code}
                    {!p.archived &&
                      ` · ${current ? format.range(current, day.slice(0, 4)) : t("noCurrent")}`}
                  </Num>
                </span>
                {current && p.billable && !p.archived && (
                  <Num className="text-right text-muted-foreground">
                    {format.price(current.rateCents)}
                  </Num>
                )}
                <ChevronRight
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground"
                  strokeWidth={1.5}
                />
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

type Action = { kind: "invoice" | "reopen" | "delete"; period: Period };

function ProjectDetail({ project }: { project: Project }) {
  const t = useTranslations("Projects");
  const p = useTranslations("Periods");
  const common = useTranslations("Common");
  const app = useApp();
  const format = useFormat();
  const [, change] = useSearch();
  const { data, failed, retry } = useQuery({ type: "summary", projectId: project.id });
  // The figures stay on screen while the new ones arrive.
  const [summary, setSummary] = useState<ProjectSummary>();
  if (data && data !== summary) setSummary(data);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [dialog, setDialog] = useState<{ period?: Period } | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const periods = periodsOf(app.base.periods, project.id).toReversed();
  const totals = new Map(summary?.periods.map((x) => [x.periodId, x]));

  const sum = action && totals.get(action.period.id);

  const run = {
    invoice: { command: "period.invoice", done: p("invoicedDone") },
    reopen: { command: "period.reopen", done: p("reopened") },
    delete: { command: "period.delete", done: p("deleted") },
  } as const;

  return (
    <Screen
      title={project.name}
      action={
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="h-11 bg-card px-5" onClick={() => setEditing(true)}>
            {common("edit")}
          </Button>
          <Button
            variant="outline"
            className="h-11 bg-card px-5"
            onClick={() =>
              app.act(
                { type: "project.archive", id: project.id, archived: !project.archived },
                project.archived ? t("unarchivedDone") : t("archivedDone"),
              )
            }
          >
            {project.archived ? t("unarchive") : t("archive")}
          </Button>
          {summary?.total.entries === 0 && (
            <Button
              variant="ghost"
              className="h-11 px-4 text-destructive"
              onClick={() => setDeleting(true)}
            >
              {common("delete")}
            </Button>
          )}
        </div>
      }
    >
      <div className="order-first -mb-3">
        <Button
          variant="ghost"
          className="-ml-3 h-11 gap-1.5 px-3 text-muted-foreground"
          onClick={() => change({ project: null })}
        >
          <ArrowLeft aria-hidden strokeWidth={1.5} />
          {t("all")}
        </Button>
      </div>
      <p className="-mt-2 flex flex-wrap items-center gap-2 text-muted-foreground">
        <Swatch color={project.color} striped={!project.billable} />
        <Num>{project.code}</Num>
        {!project.billable && <Tag>{common("notBillable")}</Tag>}
        {project.archived && <Tag>{t("archivedTag")}</Tag>}
      </p>
      {project.notes && <p className="max-w-prose whitespace-pre-wrap">{project.notes}</p>}
      {failed && <LoadFailed retry={retry} />}
      {!summary && !failed && <Loading />}
      {summary && (
        <div className="grid grid-cols-2 gap-3">
          <Figure label={t("totalHours")} value={duration(summary.total.minutes)} />
          <Figure label={t("totalValue")} value={format.money(summary.total.cents)} />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
        <h2 className="text-lg font-semibold">{p("title")}</h2>
        <Button variant="outline" className="h-11 gap-2 bg-card px-5" onClick={() => setDialog({})}>
          <Plus aria-hidden strokeWidth={1.5} />
          {p("add")}
        </Button>
      </div>
      <Card className="overflow-hidden">
        <ul className="divide-y">
          {periods.map((period) => (
            <PeriodRow
              key={period.id}
              period={period}
              totals={totals.get(period.id)}
              onEdit={() => setDialog({ period })}
              onAction={(kind) => setAction({ kind, period })}
              canDelete={periods.length > 1}
            />
          ))}
        </ul>
      </Card>
      <OutsideHours outside={summary?.outside} />

      {editing && <ProjectDialog project={project} onClose={() => setEditing(false)} />}
      {dialog && (
        <PeriodDialog
          projectId={project.id}
          period={dialog.period}
          otherPrice={dialog.period && totals.get(dialog.period.id)?.otherPrice}
          onClose={() => setDialog(null)}
        />
      )}
      {action && (
        <Confirm
          open
          onClose={() => setAction(null)}
          title={p(`${action.kind}Title`)}
          text={
            p(`${action.kind}Text`) +
            (action.kind === "delete" && action.period === periods[0] && project.autoPeriods
              ? ` ${p("deleteLast")}`
              : "")
          }
          action={p(action.kind)}
          destructive={action.kind === "delete"}
          onConfirm={async () => {
            const { command, done } = run[action.kind];
            const target = { id: action.period.id, was: action.period };
            await app.act(
              command === "period.invoice" && sum
                ? { type: command, ...target, seen: { minutes: sum.minutes, cents: sum.cents } }
                : { type: command, ...target },
              done,
            );
            setAction(null);
          }}
        >
          <Num>{format.range(action.period)}</Num>
          {action.kind === "invoice" && sum && (
            <Num className="block text-lg">
              {format.money(sum.cents)} · {duration(sum.minutes)}
            </Num>
          )}
        </Confirm>
      )}
      <Confirm
        open={deleting}
        onClose={() => setDeleting(false)}
        title={t("deleteTitle", { name: project.name })}
        text={t("deleteText")}
        action={common("delete")}
        destructive
        onConfirm={async () => {
          const result = await app.act(
            { type: "project.delete", id: project.id, was: project },
            t("deleted"),
          );
          setDeleting(false);
          if (result.ok) change({ project: null }, { replace: true });
        }}
      />
    </Screen>
  );
}

function PeriodRow({
  period,
  totals,
  onEdit,
  onAction,
  canDelete,
}: {
  period: Period;
  totals?: PeriodTotals;
  onEdit: () => void;
  onAction: (kind: Action["kind"]) => void;
  canDelete: boolean;
}) {
  const t = useTranslations("Periods");
  const { day } = useApp();
  const format = useFormat();
  const current = period.start <= day && day <= period.end;
  const days = daysBetween(period.start, period.end) + 1;
  return (
    <li className="flex items-center gap-1 pr-2">
      <button
        type="button"
        onClick={period.invoiced ? () => onAction("reopen") : onEdit}
        className="flex min-w-0 flex-1 items-start justify-between gap-3 py-3 pr-2 pl-4 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:ring-inset"
      >
        <span className="flex min-w-0 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Num className="whitespace-normal">{format.range(period, day.slice(0, 4))}</Num>
            {current && <Tag className="bg-primary-tint text-primary">{t("current")}</Tag>}
            {period.invoiced && (
              <Tag className="bg-green-tint text-success-strong">{t("invoiced")}</Tag>
            )}
            {!period.invoiced && period.end < day && !!totals?.cents && (
              <Tag className="bg-amber-tint text-warning">{t("notInvoiced")}</Tag>
            )}
          </span>
          <span className="text-xs text-muted-foreground">
            {t("days", { count: days })} · <Num>{format.price(period.rateCents)}</Num>
          </span>
          {totals && totals.otherPrice > 0 && (
            <span className="text-xs text-warning">
              {t("otherPrice", { count: totals.otherPrice })}
            </span>
          )}
        </span>
        {totals && (
          <span className="flex flex-col items-end gap-1">
            <Num>{format.money(totals.cents)}</Num>
            <Num className="text-xs text-muted-foreground">{duration(totals.minutes)}</Num>
          </span>
        )}
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            className="size-11 text-muted-foreground"
            aria-label={t("options", {
              start: format.day(period.start),
              end: format.day(period.end),
            })}
          >
            <EllipsisVertical aria-hidden strokeWidth={1.5} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem className="h-11" asChild>
            <Link href={{ pathname: "/costs", query: { view: "billing", period: period.id } }}>
              {t("seeCosts")}
            </Link>
          </DropdownMenuItem>
          {!period.invoiced && (
            <DropdownMenuItem className="h-11" onSelect={onEdit}>
              {t("editTitle")}
            </DropdownMenuItem>
          )}
          {!period.invoiced && period.end < day && totals && (
            <DropdownMenuItem className="h-11" onSelect={() => onAction("invoice")}>
              {t("invoice")}
            </DropdownMenuItem>
          )}
          {period.invoiced && (
            <DropdownMenuItem className="h-11" onSelect={() => onAction("reopen")}>
              {t("reopen")}
            </DropdownMenuItem>
          )}
          {!period.invoiced && canDelete && (
            <DropdownMenuItem className="h-11 text-destructive" onSelect={() => onAction("delete")}>
              {t("delete")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
