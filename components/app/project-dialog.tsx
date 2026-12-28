"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronDown } from "lucide-react";
import { notify } from "@/components/common/toaster";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { monthFrom } from "@/core/periods";
import { PROJECT_COLORS, type Project, type ProjectColor } from "@/core/types";
import { colorOf, Field, FormDialog, SwitchField } from "./parts";
import { PeriodFields, PlannedField, usePeriodForm } from "./period-form";
import { useApp, useErrorText } from "./provider";
import { newId } from "@/lib/new-id";

/** Create a project, with its first period, or change one. Mounted only while open. */
export function ProjectDialog({ project, onClose }: { project?: Project; onClose: () => void }) {
  const t = useTranslations("Projects");
  const common = useTranslations("Common");
  const app = useApp();
  const errorText = useErrorText();
  // It may change on another device while this is open: the server compares.
  const [was] = useState(project);
  const [code, setCode] = useState(project?.code ?? "");
  const [name, setName] = useState(project?.name ?? "");
  // The first colour nobody has yet.
  const [color, setColor] = useState<ProjectColor>(
    () =>
      project?.color ??
      PROJECT_COLORS.find((c) => !app.base.projects.some((p) => p.color === c && !p.archived)) ??
      "navy",
  );
  const [billable, setBillable] = useState(project?.billable ?? true);
  const [autoPeriods, setAutoPeriods] = useState(project?.autoPeriods ?? true);
  const [notes, setNotes] = useState(project?.notes ?? "");
  const [formId] = useState(newId);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = usePeriodForm(
    {
      start: `${app.day.slice(0, 8)}01`,
      end: monthFrom(`${app.day.slice(0, 8)}01`),
      rateCents: null,
      plannedMinutes: null,
    },
    billable,
  );
  const missing = (value: string) => (checked && !value.trim() ? common("required") : null);

  const save = async () => {
    setChecked(true);
    setError(null);
    const period = project ? null : first.read();
    if (!code.trim() || !name.trim() || (!project && !period)) return;
    const fields = { code, name, color, billable, autoPeriods, notes };
    const result = await app.run(
      was
        ? { type: "project.update", id: was.id, ...fields, was }
        : { type: "project.create", id: formId, ...fields, period: period! },
    );
    if (!result.ok) return setError(errorText(result));
    notify("done", project ? t("saved") : t("created"));
    onClose();
  };

  const notesField = (
    <Field label={t("notes")}>
      {(props) => (
        <Textarea
          {...props}
          maxLength={20_000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      )}
    </Field>
  );

  return (
    <FormDialog
      open
      title={project ? t("editTitle") : t("new")}
      submitLabel={project ? undefined : t("create")}
      onClose={onClose}
      onSubmit={save}
      error={error}
    >
      <div className="grid grid-cols-[2fr_3fr] gap-3">
        <Field label={t("code")} error={missing(code)}>
          {(props) => (
            <Input
              {...props}
              className="h-11"
              maxLength={40}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          )}
        </Field>
        <Field label={t("name")} error={missing(name)}>
          {(props) => (
            <Input
              {...props}
              className="h-11"
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 font-medium">{t("color")}</legend>
        <div className="grid grid-cols-8 sm:flex sm:gap-1">
          {PROJECT_COLORS.map((c) => (
            <label
              key={c}
              title={t(`colors.${c}`)}
              className="relative flex h-11 sm:w-11 cursor-pointer items-center justify-center rounded-full has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
            >
              <input
                type="radio"
                name="color"
                className="absolute inset-0 cursor-pointer opacity-0"
                aria-label={t(`colors.${c}`)}
                checked={color === c}
                onChange={() => setColor(c)}
              />
              <span
                aria-hidden
                className="flex size-7 items-center justify-center rounded-full text-white"
                style={{ background: colorOf(c) }}
              >
                {color === c && <Check className="size-4" strokeWidth={2.5} />}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <SwitchField
        label={t("billable")}
        help={t("billableHelp")}
        checked={billable}
        onChange={setBillable}
      />
      {!project && (
        <fieldset className="flex flex-col gap-3 border-t pt-4">
          <legend className="float-left text-base font-semibold">{t("firstPeriod")}</legend>
          <PeriodFields {...first.props} hidePlanned />
        </fieldset>
      )}
      <SwitchField
        label={t("autoPeriods")}
        help={t("autoPeriodsHelp")}
        checked={autoPeriods}
        onChange={setAutoPeriods}
      />
      {project ? (
        notesField
      ) : (
        <details className="group rounded-md border">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-md p-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <span>
              <span className="block font-medium">{t("more")}</span>
              <span className="text-xs text-muted-foreground">{t("moreHelp")}</span>
            </span>
            <ChevronDown aria-hidden className="size-4 group-open:rotate-180" strokeWidth={1.5} />
          </summary>
          <div className="flex flex-col gap-4 p-3 pt-1">
            <PlannedField {...first.props} />
            {notesField}
          </div>
        </details>
      )}
    </FormDialog>
  );
}
