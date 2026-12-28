import { mkdtempSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Command } from "@/core/commands";
import { createHours, openStore } from "./store";

export const NOW = "2026-12-22T12:00:00.000Z";

/** A new folder with an empty file of hours, and a place for the copies. */
export async function place() {
  const root = mkdtempSync(path.join(tmpdir(), "timelogger-local-"));
  const [data, nas] = [path.join(root, "data"), path.join(root, "nas")];
  await mkdir(data);
  await mkdir(nas);
  await createHours(data, "Europe/Lisbon", new Date(NOW));
  const now = () => new Date(NOW);
  return { root, data, nas, now, file: path.join(data, "hours.json"), store: openStore(data, now) };
}

export const project = (code: string): Command => ({
  type: "project.create",
  code,
  name: `Projeto ${code}`,
  color: "navy",
  billable: true,
  notes: "",
  autoPeriods: false,
  period: { start: "2026-12-01", end: "2026-12-31", rateCents: 4550, plannedMinutes: null },
});

export const hours = (projectId: string, start: string, end: string): Command => ({
  type: "entry.create",
  projectId,
  day: "2026-12-18",
  start,
  end,
  description: "Visita",
  billable: true,
});
