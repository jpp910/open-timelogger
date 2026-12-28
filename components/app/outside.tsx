"use client";

import { useTranslations } from "next-intl";
import type { Totals } from "@/core/money";
import { duration } from "@/lib/format/hours";
import { Card, Num } from "./parts";
import { useFormat } from "./provider";

/** Hours on days without a period: easy to forget when invoicing. */
export function OutsideHours({ outside }: { outside?: Totals }) {
  const t = useTranslations("Periods");
  const format = useFormat();
  if (!outside?.entries) return null;
  return (
    <Card className="flex items-start justify-between gap-4 p-4">
      <div>
        <h3 className="font-medium">{t("outsideTitle")}</h3>
        <p className="text-xs text-muted-foreground">{t("outsideText")}</p>
      </div>
      <div className="flex flex-col items-end">
        <Num>{duration(outside.minutes)}</Num>
        <Num className="text-xs text-muted-foreground">{format.money(outside.cents)}</Num>
      </div>
    </Card>
  );
}
