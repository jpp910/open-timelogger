import "server-only";
import { randomUUID } from "node:crypto";
import type { Answers, CommandResult, Query } from "@/core/api";
import type { Command } from "@/core/commands";
import { today } from "@/core/dates";
import { entriesNeeded, isEmpty, run, type Changes } from "@/core/engine";
import { missingPeriods, periodsOf } from "@/core/periods";
import type { Entry, Period, Project, ProjectColor, State, Timer } from "@/core/types";
import { byTime, projectSummary } from "@/core/views";
import { periodCsv } from "@/core/csv";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { audit } from "./audit";

// The only door to someone's hours. Every function receives the userId of the session, and every
// line that reads or writes carries it.

type Tx = Prisma.TransactionClient;

const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const toDay = (date: Date) => date.toISOString().slice(0, 10);

const projectFields = {
  id: true,
  code: true,
  name: true,
  color: true,
  billable: true,
  notes: true,
  archived: true,
  autoPeriods: true,
} as const;

async function loadBase(db: Tx, userId: string): Promise<Omit<State, "entries">> {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { timeZone: true },
  });
  const projects = await db.project.findMany({
    where: { userId },
    select: projectFields,
    orderBy: { createdAt: "asc" },
  });
  const periods = await db.period.findMany({
    where: { userId },
    omit: { userId: true },
    orderBy: { start: "asc" },
  });
  const timer = await db.timer.findUnique({ where: { userId }, omit: { userId: true } });
  return {
    timeZone: user.timeZone,
    projects: projects.map((p): Project => ({ ...p, color: p.color as ProjectColor })),
    periods: periods.map((p): Period => ({ ...p, start: toDay(p.start), end: toDay(p.end) })),
    timer: timer && ({ ...timer, startedAt: timer.startedAt.toISOString() } satisfies Timer),
  };
}

async function loadEntries(
  db: Tx,
  userId: string,
  where: Pick<Prisma.EntryWhereInput, "id" | "projectId" | "day">,
): Promise<Entry[]> {
  const rows = await db.entry.findMany({ where: { ...where, userId }, omit: { userId: true } });
  return rows
    .map((e) => ({
      ...e,
      day: toDay(e.day),
      startedAt: e.startedAt.toISOString(),
      endedAt: e.endedAt.toISOString(),
    }))
    .sort(byTime);
}

/** Writes what the rules decided. Entries and periods have nothing hanging from them. */
export async function write(tx: Tx, userId: string, changes: Changes) {
  const { projects, periods, entries, timer, timeZone } = changes;
  const ids = (t: { put: { id: string }[]; remove: string[] }) => ({
    userId,
    id: { in: [...t.remove, ...t.put.map((x) => x.id)] },
  });
  if (timeZone !== undefined) await tx.user.update({ where: { id: userId }, data: { timeZone } });
  if (timer !== undefined) await tx.timer.deleteMany({ where: { userId } });
  if (entries.put.length + entries.remove.length)
    await tx.entry.deleteMany({ where: ids(entries) });
  if (periods.put.length + periods.remove.length)
    await tx.period.deleteMany({ where: ids(periods) });
  if (projects.remove.length)
    await tx.project.deleteMany({ where: { userId, id: { in: projects.remove } } });

  for (const { id, ...data } of projects.put) {
    const { count } = await tx.project.updateMany({ where: { userId, id }, data });
    if (count === 0) await tx.project.create({ data: { id, userId, ...data } });
  }
  if (periods.put.length) {
    await tx.period.createMany({
      data: periods.put.map((p) => ({
        ...p,
        userId,
        start: toDate(p.start),
        end: toDate(p.end),
      })),
    });
  }
  if (entries.put.length) {
    await tx.entry.createMany({
      data: entries.put.map((e) => ({ ...e, userId, day: toDate(e.day) })),
    });
  }
  if (timer) await tx.timer.create({ data: { ...timer, userId } });
}

/**
 * Runs a command with the person's row locked: two devices at the same time take turns, and all is
 * written or nothing is.
 */
export async function runCommand(
  db: PrismaClient,
  userId: string,
  command: Command,
  { preview = false, now = new Date() }: { preview?: boolean; now?: Date } = {},
): Promise<CommandResult> {
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`select 1 from "User" where "id" = ${userId} for update`;
      const base = await loadBase(tx, userId);
      const needed = entriesNeeded(command, base.periods);
      const entries = Object.values(needed).some(Boolean)
        ? await loadEntries(tx, userId, needed)
        : [];
      const result = run({ ...base, entries }, command, {
        now: now.toISOString(),
        newId: randomUUID,
      });
      if (!result.ok) return result;
      if (!preview && !isEmpty(result.changes)) {
        await write(tx, userId, result.changes);
        if (command.type === "period.reopen" || command.type === "period.invoice") {
          await audit(tx, userId, command.type, command.id);
        }
      }
      return {
        ok: true,
        ...(result.effect && { effect: result.effect }),
        ...(isEmpty(result.changes) && { unchanged: true as const }),
      };
    },
    { maxWait: 10_000, timeout: 20_000 },
  );
}

/** Is there a billing period to create for today? */
function periodsMissing({ projects, periods, timeZone }: Omit<State, "entries">, now: Date) {
  const day = today(now.toISOString(), timeZone);
  return projects.some((p) => {
    const last = periodsOf(periods, p.id).at(-1);
    return p.autoPeriods && !p.archived && last && missingPeriods(last, day, () => "").length > 0;
  });
}

export async function answer<T extends Query["type"]>(
  db: PrismaClient,
  userId: string,
  query: Extract<Query, { type: T }>,
  now?: Date,
): Promise<Answers[T] | null>;
export async function answer(
  db: PrismaClient,
  userId: string,
  query: Query,
  now = new Date(),
): Promise<Answers[Query["type"]] | null> {
  if (query.type === "entries") {
    return loadEntries(db, userId, {
      day: { gte: toDate(query.from), lte: toDate(query.to) },
      ...(query.projectId && { projectId: query.projectId }),
    });
  }
  let base = await loadBase(db, userId);
  if (query.type === "base") {
    if (periodsMissing(base, now)) {
      await runCommand(db, userId, { type: "periods.ensure" }, { now });
      base = await loadBase(db, userId);
    }
    return { ...base, now: now.toISOString() };
  }
  if (query.type === "summary") {
    const { projectId } = query;
    if (!base.projects.some((p) => p.id === projectId)) return null;
    return projectSummary(projectId, base.periods, await loadEntries(db, userId, { projectId }));
  }
  const period = base.periods.find((p) => p.id === query.periodId);
  const project = base.projects.find((p) => p.id === period?.projectId);
  if (!period || !project) return null;
  const entries = await loadEntries(db, userId, {
    projectId: project.id,
    day: { gte: toDate(period.start), lte: toDate(period.end) },
  });
  await audit(db, userId, "period.exported", period.id);
  return periodCsv(project, period, entries, query.language);
}

/** Everything the app keeps about someone, for "Export my data". */
export async function exportAccount(db: PrismaClient, userId: string) {
  const { createdAt, name, email, locale, isAdmin } = await db.user.findUniqueOrThrow({
    where: { id: userId },
  });
  const base = await loadBase(db, userId);
  const entries = await loadEntries(db, userId, {});
  const activity = await db.auditLog.findMany({
    // What the person did, and what an administrator did to the account.
    where: { OR: [{ userId }, { target: userId }] },
    select: { at: true, action: true, target: true },
    orderBy: { at: "asc" },
  });
  const sessions = await db.session.findMany({
    where: { userId },
    select: { createdAt: true, expiresAt: true, ipAddress: true, userAgent: true },
  });
  await audit(db, userId, "account.exported");
  return {
    account: { name, email, locale, isAdmin, createdAt },
    ...base,
    entries,
    sessions,
    activity,
  };
}
