"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { minutesIn } from "@/core/money";
import type { Project } from "@/core/types";
import type { Bar } from "@/core/views";
import { duration, shortDuration } from "@/lib/format/hours";
import { colorOf, Num, Swatch } from "./parts";

const LEFT = 30;
const TOP = 20;
const HEIGHT = 140;
const BOTTOM = 22;

/** Round steps of the scale: from 15 minutes up to days of work. */
const STEPS = [15, 30, 60, 120, 180, 240, 360, 480, 720, 1440];

export type Column = {
  bar: Bar;
  /** Under the axis; empty where it would not fit. */
  tick: string;
  /** In the tooltip and in the table. */
  name: string;
};

/**
 * Stacked bars of hours, one colour per project; the striped part is not billable. Press or hover
 * a column for its numbers; screen readers get the same as a table.
 */
export function HoursChart({
  title,
  columns,
  projects,
  values,
  max,
}: {
  title: string;
  columns: Column[];
  projects: Project[];
  /** Writes the total over each bar (few columns only). */
  values?: boolean;
  /** Fixed top of the scale, in minutes. */
  max?: number;
}) {
  const t = useTranslations("Costs");
  const pattern = useId();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(330);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(240, entry!.contentRect.width)),
    );
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const highest = max ?? Math.max(...columns.map((c) => c.bar.seconds / 60), 60);
  const step = STEPS.find((s) => highest / s <= 4) ?? 1440;
  const top = max ?? Math.ceil(highest / step) * step;
  const slot = (width - LEFT) / columns.length;
  const barWidth = Math.min(28, slot * 0.72);
  const y = (minutes: number) => TOP + HEIGHT - (minutes / top) * HEIGHT;
  const total = columns.reduce((sum, c) => sum + c.bar.seconds, 0);
  const byId = new Map(projects.map((p) => [p.id, p]));
  const shown = active === null ? null : columns[active];

  return (
    <div
      ref={box}
      className="relative"
      onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
    >
      <svg
        role="img"
        aria-label={t("chartLabel", { title, total: duration(minutesIn(total)) })}
        width={width}
        height={TOP + HEIGHT + BOTTOM}
        className="block max-w-full font-mono text-[11px] font-medium"
      >
        <defs>
          {projects.map((p) => (
            <pattern
              key={p.id}
              id={`${pattern}-${p.id}`}
              width="5"
              height="5"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="5" height="5" fill={colorOf(p.color)} />
              <rect width="2" height="5" fill="white" fillOpacity="0.55" />
            </pattern>
          ))}
        </defs>
        {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((m) => (
          <g key={m}>
            <line
              x1={LEFT}
              x2={width}
              y1={y(m)}
              y2={y(m)}
              stroke={m ? "var(--grid)" : "var(--input)"}
            />
            <text x="0" y={y(m) + 4} className="fill-muted-foreground">
              {m === 0 ? "0" : m % 60 ? `${m}m` : `${m / 60}h`}
            </text>
          </g>
        ))}
        {columns.map(({ bar, tick }, i) => {
          const x = LEFT + i * slot + (slot - barWidth) / 2;
          let from = 0;
          const parts = bar.segments.flatMap((s) => [
            { id: s.projectId, seconds: s.billableSeconds, striped: false },
            { id: s.projectId, seconds: s.seconds - s.billableSeconds, striped: true },
          ]);
          const visible = parts.filter((s) => s.seconds > 0);
          return (
            <g key={bar.key} opacity={active === null || active === i ? 1 : 0.45}>
              {visible.map((s, j) => {
                const bottom = y(from);
                from += s.seconds / 60;
                const last = j === visible.length - 1;
                // 2 px between pieces; even one minute shows.
                const h = Math.max(1.5, bottom - y(from) - (last ? 0 : 2));
                const r = last ? Math.min(4, barWidth / 2, h) : 0;
                const project = byId.get(s.id);
                return (
                  <path
                    key={`${s.id}${s.striped}`}
                    d={`M${x} ${bottom}V${bottom - h + r}q0 ${-r} ${r} ${-r}h${barWidth - 2 * r}q${r} 0 ${r} ${r}V${bottom}Z`}
                    fill={
                      s.striped ? `url(#${pattern}-${s.id})` : project && colorOf(project.color)
                    }
                  />
                );
              })}
              {values && bar.seconds >= 60 && (
                <text
                  x={x + barWidth / 2}
                  y={y(bar.seconds / 60) - 6}
                  textAnchor="middle"
                  className="fill-foreground"
                >
                  {shortDuration(minutesIn(bar.seconds))}
                </text>
              )}
              {tick && (
                <text
                  x={
                    i === 0 && slot < 20
                      ? x
                      : i === columns.length - 1 && slot < 20
                        ? x + barWidth
                        : x + barWidth / 2
                  }
                  y={TOP + HEIGHT + 16}
                  textAnchor={
                    slot >= 20
                      ? "middle"
                      : i === 0
                        ? "start"
                        : i === columns.length - 1
                          ? "end"
                          : "middle"
                  }
                  className="fill-muted-foreground"
                >
                  {tick}
                </text>
              )}
              {/* The whole height answers, not just the bar. */}
              <rect
                x={LEFT + i * slot}
                y={TOP}
                width={slot}
                height={HEIGHT}
                fill="transparent"
                onPointerEnter={() => setActive(i)}
                onPointerDown={() => setActive(i)}
              />
            </g>
          );
        })}
      </svg>
      {shown && active !== null && (
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 z-10 w-max max-w-60 rounded-md border bg-popover px-3 py-2 text-xs shadow-float"
          style={
            active < columns.length / 2
              ? { left: LEFT + (active + 1) * slot + 4 }
              : { right: width - LEFT - active * slot + 4 }
          }
        >
          <div className="flex justify-between gap-4 font-medium">
            <span>{shown.name}</span>
            <Num>{duration(minutesIn(shown.bar.seconds))}</Num>
          </div>
          {shown.bar.segments.map((s) => {
            const p = byId.get(s.projectId);
            return (
              p && (
                <div
                  key={s.projectId}
                  className="mt-1 flex items-center justify-between gap-4 text-muted-foreground"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <Swatch color={p.color} striped={s.billableSeconds === 0} />
                    <span className="truncate">{p.name}</span>
                  </span>
                  <Num>{duration(minutesIn(s.seconds))}</Num>
                </div>
              )
            );
          })}
        </div>
      )}
      <div className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">{t("column")}</th>
              {projects.map((p) => (
                <th key={p.id} scope="col">
                  {p.name}
                </th>
              ))}
              <th scope="col">{t("totalHours")}</th>
            </tr>
          </thead>
          <tbody>
            {columns
              .filter((c) => c.bar.seconds > 0)
              .map(({ bar, name }) => (
                <tr key={bar.key}>
                  <th scope="row">{name}</th>
                  {projects.map((p) => (
                    <td key={p.id}>
                      {duration(
                        minutesIn(bar.segments.find((s) => s.projectId === p.id)?.seconds ?? 0),
                      )}
                    </td>
                  ))}
                  <td>{duration(minutesIn(bar.seconds))}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Hours of each project on each day, under the bars. The chart's own table says it in words. */
export function WeekTable({ columns, projects }: { columns: Column[]; projects: Project[] }) {
  return (
    <div aria-hidden className="mt-1 divide-y border-t font-mono text-[11px] font-medium">
      {projects.map((p) => (
        <div
          key={p.id}
          className="grid h-7 items-center text-center"
          style={{ gridTemplateColumns: `${LEFT}px repeat(${columns.length}, minmax(0, 1fr))` }}
        >
          <Swatch color={p.color} striped={!p.billable} className="ml-1" />
          {columns.map(({ bar }) => {
            const minutes = minutesIn(bar.segments.find((s) => s.projectId === p.id)?.seconds ?? 0);
            return minutes ? (
              <span key={bar.key}>{shortDuration(minutes)}</span>
            ) : (
              <span key={bar.key} className="text-muted-foreground">
                –
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function Legend({ projects, striped }: { projects: Project[]; striped: boolean }) {
  const t = useTranslations("Costs");
  if (projects.length < 2 && !striped) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
      {projects.length > 1 &&
        projects.map((p) => (
          <li key={p.id} className="flex min-w-0 items-center gap-1.5">
            <Swatch color={p.color} />
            <span className="truncate">{p.name}</span>
          </li>
        ))}
      {striped && <li>{t("hatched")}</li>}
    </ul>
  );
}
