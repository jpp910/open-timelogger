"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { notify } from "@/components/common/toaster";
import type { ScreenCommand } from "@/core/commands";
import type { PeriodEffect } from "@/core/engine";
import { nextPeriod, periodsOf } from "@/core/periods";
import type { Period } from "@/core/types";
import { duration } from "@/lib/format/hours";
import { FormDialog, Num, SwitchField } from "./parts";
import { PeriodFields, usePeriodForm } from "./period-form";
import { useApp, useErrorText, useFormat } from "./provider";

type PeriodCommand = Extract<ScreenCommand, { type: "period.create" | "period.update" }>;

const needsReview = (e: PeriodEffect) =>
  e.repriced.entries > 0 ||
  e.left.entries > 0 ||
  e.neighbours.length > 0 ||
  e.created.length > 0 ||
  e.before.cents !== e.after.cents ||
  e.before.entries !== e.after.entries;

/** Create or adjust a period. If hours already recorded change, says how before saving. */
export function PeriodDialog({
  projectId,
  period,
  otherPrice = 0,
  onClose,
}: {
  projectId: string;
  period?: Period;
  /** Entries of the period with another price. */
  otherPrice?: number;
  onClose: () => void;
}) {
  const t = useTranslations("Periods");
  const app = useApp();
  const errorText = useErrorText();
  const last = periodsOf(app.base.periods, projectId).at(-1);
  const form = usePeriodForm(
    period ??
      (last
        ? nextPeriod(last, "")
        : { start: app.day, end: app.day, rateCents: 0, plannedMinutes: null }),
  );
  const [applyPrice, setApplyPrice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<{ command: PeriodCommand; effect: PeriodEffect } | null>(
    null,
  );
  // The period may change on another device while this is open: the server compares.
  const [was] = useState(period);

  /** Asks what would change, and shows it if any hours change. */
  const check = async (command: PeriodCommand, changedMeanwhile = false) => {
    const preview = await app.api.run(command, true);
    if (!preview.ok) {
      setReview(null);
      return setError(errorText(preview));
    }
    const effect = preview.effect!;
    if (changedMeanwhile || needsReview(effect)) {
      setReview({ command, effect });
      return setError(changedMeanwhile ? t("reviewChanged") : null);
    }
    await save(command, effect);
  };

  const save = async (command: PeriodCommand, effect: PeriodEffect) => {
    const result = await app.run({ ...command, seen: JSON.stringify(effect) });
    if (!result.ok && result.error === "valuesChanged") return check(command, true);
    if (!result.ok) {
      setReview(null);
      return setError(errorText(result));
    }
    notify("done", t("saved"));
    onClose();
  };

  const submit = async () => {
    setError(null);
    if (review) return save(review.command, review.effect);
    const values = form.read();
    if (!values) return;
    await check(
      was
        ? {
            type: "period.update",
            id: was.id,
            ...values,
            adjustNeighbours: true,
            applyPrice,
            was,
          }
        : { type: "period.create", projectId, ...values },
    );
  };

  if (review) {
    return (
      <FormDialog
        open
        title={t("review")}
        submitLabel={t("apply")}
        onClose={() => {
          setReview(null);
          setError(null);
        }}
        onSubmit={submit}
        error={error}
      >
        <Review effect={review.effect} />
      </FormDialog>
    );
  }
  return (
    <FormDialog
      open
      title={period ? t("editTitle") : t("newTitle")}
      onClose={onClose}
      onSubmit={submit}
      error={error}
    >
      <PeriodFields {...form.props} />
      {otherPrice > 0 && (
        <SwitchField
          label={t("applyPrice")}
          help={t("otherPrice", { count: otherPrice })}
          checked={applyPrice}
          onChange={setApplyPrice}
        />
      )}
    </FormDialog>
  );
}

function Review({ effect }: { effect: PeriodEffect }) {
  const t = useTranslations("Periods");
  const format = useFormat();
  const change = (before: number, after: number) =>
    before === after
      ? t("reviewSame", { before: format.money(before) })
      : t("reviewChange", { before: format.money(before), after: format.money(after) });
  const { repriced, left, neighbours, created } = effect;
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex list-disc flex-col gap-2 pl-5">
        {neighbours.map(({ before, after }) => (
          <li key={after.id}>
            {t("reviewNeighbour", {
              oldStart: format.day(before.start),
              oldEnd: format.day(before.end),
              start: format.day(after.start),
              end: format.day(after.end, "withYear"),
            })}
          </li>
        ))}
        {created.map(({ start, end, rateCents }) => (
          <li key={start}>
            {t("reviewCreated", {
              start: format.day(start),
              end: format.day(end, "withYear"),
              price: format.price(rateCents),
            })}
          </li>
        ))}
        {repriced.entries > 0 && (
          <li>
            {t("reviewRepriced", { count: repriced.entries, duration: duration(repriced.minutes) })}
          </li>
        )}
        {left.entries > 0 && (
          <li>{t("reviewLeft", { count: left.entries, duration: duration(left.minutes) })}</li>
        )}
      </ul>
      <dl className="grid gap-3 rounded-md bg-muted p-4">
        <div>
          <dt className="text-muted-foreground">{t("reviewValue")}</dt>
          <dd>
            <Num className="whitespace-normal">
              {change(effect.before.cents, effect.after.cents)}
            </Num>
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t("reviewProject")}</dt>
          <dd>
            <Num className="whitespace-normal">
              {change(effect.projectCents.before, effect.projectCents.after)}
            </Num>
          </dd>
        </div>
      </dl>
    </div>
  );
}
