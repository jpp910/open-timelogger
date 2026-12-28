"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Lock } from "lucide-react";
import { notify } from "@/components/common/toaster";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isDay, local } from "@/core/dates";
import { entryPrice } from "@/core/engine";
import { minutesOf } from "@/core/money";
import { periodOn } from "@/core/periods";
import type { Entry } from "@/core/types";
import { duration } from "@/lib/format/hours";
import { Confirm, Field, FormDialog, ProjectSelect, SwitchField } from "./parts";
import { useApp, useErrorText, useFormat } from "./provider";
import { newId } from "@/lib/new-id";

/** Add hours by hand (`entry` absent) or change an entry. Mounted only while open. */
export function EntryDialog({
  entry,
  projectId = "",
  onClose,
}: {
  entry?: Entry;
  projectId?: string;
  onClose: () => void;
}) {
  const t = useTranslations("Entry");
  const common = useTranslations("Common");
  const hours = useTranslations("Hours");
  const app = useApp();
  const format = useFormat();
  const errorText = useErrorText();
  const [project, setProject] = useState(entry?.projectId ?? projectId);
  const [description, setDescription] = useState(entry?.description ?? "");
  const [day, setDay] = useState(entry?.day ?? app.day);
  const [start, setStart] = useState(entry ? local(entry.startedAt, entry.timeZone).time : "");
  const [end, setEnd] = useState(entry ? local(entry.endedAt, entry.timeZone).time : "");
  const [billable, setBillable] = useState(
    entry?.billable ?? app.project(projectId)?.billable ?? true,
  );
  const [formId] = useState(newId);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const missing = (value: string) => (checked && !value ? common("required") : null);
  const locked = entry && periodOn(app.base.periods, entry.projectId, entry.day)?.invoiced;

  // The same rule that will save it.
  const chosen = app.project(project);
  const price =
    chosen && isDay(day) && day <= app.day && day >= "2000-01-01"
      ? entryPrice(app.base, chosen, day, { now: "", newId: () => "new" }, entry).rateCents
      : null;

  const save = async () => {
    setChecked(true);
    setError(null);
    if (!project || !day || !start || !end) return;
    const seenRate = billable && price !== null ? price : undefined;
    const fields = { projectId: project, description, day, start, end, billable, seenRate };
    const result = await app.run(
      entry
        ? { type: "entry.update", id: entry.id, ...fields, was: entry }
        : { type: "entry.create", id: formId, ...fields },
    );
    if (!result.ok) return setError(errorText(result));
    notify("done", t("saved"));
    onClose();
  };

  return (
    <>
      <FormDialog
        open
        title={entry ? t("editTitle") : t("newTitle")}
        onClose={onClose}
        onSubmit={save}
        error={error}
        extra={
          entry &&
          !locked && (
            <Button
              type="button"
              variant="ghost"
              className="h-11 px-4 text-destructive"
              onClick={() => setDeleting(true)}
            >
              {common("delete")}
            </Button>
          )
        }
      >
        {locked && (
          <p className="flex gap-2 rounded-md bg-muted p-3">
            <Lock aria-hidden className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
            {t("locked")}
          </p>
        )}
        <Field label={t("project")} error={missing(project)}>
          {(props) => (
            <ProjectSelect
              {...props}
              value={project}
              placeholder={hours("chooseProject")}
              onChange={(id) => {
                setProject(id);
                setBillable(app.project(id)?.billable ?? true);
              }}
            />
          )}
        </Field>
        <Field label={t("description")}>
          {(props) => (
            <Input
              {...props}
              className="h-11"
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label={t("day")} error={missing(day)} className="max-sm:col-span-2">
            {(props) => (
              <Input
                {...props}
                type="date"
                className="h-11"
                max={app.day}
                value={day}
                onChange={(e) => setDay(e.target.value)}
              />
            )}
          </Field>
          <Field label={t("start")} error={missing(start)}>
            {(props) => (
              <Input
                {...props}
                type="time"
                className="h-11"
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            )}
          </Field>
          <Field label={t("end")} error={missing(end)}>
            {(props) => (
              <Input
                {...props}
                type="time"
                className="h-11"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            )}
          </Field>
          <p className="col-span-full -mt-1 text-xs text-muted-foreground">
            {entry && entry.timeZone !== app.base.timeZone
              ? `${t("zone", { zone: entry.timeZone })} `
              : ""}
            {t("midnight")}
          </p>
        </div>
        <SwitchField label={t("billable")} checked={billable} onChange={setBillable} />
        {billable && price !== null && (
          <p aria-live="polite" className="text-xs text-muted-foreground">
            {entry && price !== entry.rateCents
              ? t("priceChange", {
                  before: format.price(entry.rateCents),
                  after: format.price(price),
                })
              : t("price", { price: format.price(price) })}
          </p>
        )}
      </FormDialog>
      {entry && (
        <Confirm
          open={deleting}
          onClose={() => setDeleting(false)}
          title={t("deleteTitle")}
          text={t("deleteText", {
            duration: duration(minutesOf(entry)),
            name: entry.description || (app.project(entry.projectId)?.name ?? ""),
          })}
          action={common("delete")}
          destructive
          onConfirm={async () => {
            const result = await app.act(
              { type: "entry.delete", id: entry.id, was: entry },
              t("deleted"),
            );
            setDeleting(false);
            if (result.ok) onClose();
          }}
        />
      )}
    </>
  );
}
