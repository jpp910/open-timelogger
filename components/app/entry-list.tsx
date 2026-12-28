"use client";

import { useTranslations } from "next-intl";
import { local } from "@/core/dates";
import { centsOf, minutesOf } from "@/core/money";
import type { Entry } from "@/core/types";
import { duration } from "@/lib/format/hours";
import { Card, Num, Swatch, Tag } from "./parts";
import { useApp, useFormat } from "./provider";

/** Entries, the latest first. Press one to change it. */
export function EntryList({
  entries,
  onOpen,
  showDay,
}: {
  entries: Entry[];
  onOpen: (entry: Entry) => void;
  showDay?: boolean;
}) {
  const common = useTranslations("Common");
  const { project } = useApp();
  const format = useFormat();
  return (
    <Card className="overflow-hidden">
      <ul className="divide-y">
        {entries.toReversed().map((e) => {
          const p = project(e.projectId);
          if (!p) return null;
          const time = (at: string) => local(at, e.timeZone).time;
          return (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => onOpen(e)}
                className="flex w-full items-start gap-3 px-4 py-3 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:ring-inset"
              >
                <Swatch color={p.color} striped={!e.billable} className="mt-[5px]" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-medium break-words">{p.name}</span>
                  {e.description && (
                    <span className="break-words text-muted-foreground">{e.description}</span>
                  )}
                  <Num className="text-xs whitespace-normal text-muted-foreground">
                    {showDay ? format.day(e.day) : p.code} · {time(e.startedAt)} – {time(e.endedAt)}
                  </Num>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <Num>{duration(minutesOf(e))}</Num>
                  {e.billable ? (
                    <Num className="text-xs text-muted-foreground">{format.money(centsOf(e))}</Num>
                  ) : (
                    <Tag>{common("notBillable")}</Tag>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
