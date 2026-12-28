"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { isDay } from "@/core/dates";
import type { Period } from "@/core/types";
import { editable, parseNumber } from "@/lib/format/hours";
import { Field } from "./parts";
import { useFormat } from "./provider";

export type PeriodValues = Pick<Period, "start" | "end" | "rateCents" | "plannedMinutes">;

/** Dates, price and planned hours of a period: the same fields to create and to adjust. */
export function usePeriodForm(
  initial: Omit<PeriodValues, "rateCents"> & { rateCents: number | null },
  /** Without it, an empty price is zero. */
  priceRequired = true,
) {
  const { locale } = useFormat();
  const common = useTranslations("Common");
  const errors = useTranslations("Errors");
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [price, setPrice] = useState(
    initial.rateCents === null ? "" : editable(initial.rateCents / 100, locale),
  );
  const [planned, setPlanned] = useState(
    initial.plannedMinutes ? editable(Math.round(initial.plannedMinutes / 0.6) / 100, locale) : "",
  );
  const [checked, setChecked] = useState(false);

  const noPrice = !price.trim();
  const cents = noPrice && !priceRequired ? 0 : parseNumber(price);
  const hours = planned.trim() ? parseNumber(planned) : null;
  const found = {
    start: isDay(start) ? null : common("required"),
    end: !isDay(end) ? common("required") : end < start ? errors("endBeforeStart") : null,
    price:
      cents === null || cents > 100_000 ? common(noPrice ? "required" : "invalidNumber") : null,
    planned: planned.trim() && !(hours && hours <= 1_000_000) ? common("invalidNumber") : null,
  };

  return {
    /** The values, or `null` (and the errors show) if something is wrong. */
    read(): PeriodValues | null {
      setChecked(true);
      if (Object.values(found).some(Boolean)) return null;
      return {
        start,
        end,
        rateCents: Math.round(cents! * 100),
        plannedMinutes: hours ? Math.max(1, Math.round(hours * 60)) : null,
      };
    },
    props: {
      values: { start, end, price, planned },
      set: { start: setStart, end: setEnd, price: setPrice, planned: setPlanned },
      errors: checked ? found : null,
    },
  };
}

type FieldsProps = ReturnType<typeof usePeriodForm>["props"];

export function PeriodFields({
  values,
  set,
  errors,
  hidePlanned,
}: FieldsProps & { hidePlanned?: boolean }) {
  const t = useTranslations("Periods");
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-4">
      <Field label={t("start")} error={errors?.start}>
        {(props) => (
          <Input
            {...props}
            type="date"
            className="h-11"
            value={values.start}
            onChange={(e) => set.start(e.target.value)}
          />
        )}
      </Field>
      <Field label={t("end")} error={errors?.end}>
        {(props) => (
          <Input
            {...props}
            type="date"
            className="h-11"
            value={values.end}
            onChange={(e) => set.end(e.target.value)}
          />
        )}
      </Field>
      <Field label={t("price")} error={errors?.price}>
        {(props) => (
          <Input
            {...props}
            inputMode="decimal"
            className="h-11"
            value={values.price}
            onChange={(e) => set.price(e.target.value)}
          />
        )}
      </Field>
      {!hidePlanned && <PlannedField values={values} set={set} errors={errors} />}
    </div>
  );
}

export function PlannedField({ values, set, errors }: FieldsProps) {
  const t = useTranslations("Periods");
  return (
    <Field label={t("planned")} help={t("plannedHelp")} error={errors?.planned}>
      {(props) => (
        <Input
          {...props}
          inputMode="decimal"
          className="h-11"
          value={values.planned}
          onChange={(e) => set.planned(e.target.value)}
        />
      )}
    </Field>
  );
}
