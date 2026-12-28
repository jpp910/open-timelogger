import "server-only";
import { randomUUID } from "node:crypto";
import type { State } from "@/core/types";
import type { PrismaClient } from "@/generated/prisma/client";
import { write } from "./hours";

/**
 * Puts whole projects, with their periods and hours, into an account that has none (samples, or
 * hours brought from another app). All or nothing. Ids are new: they are unique in the database.
 */
export async function writeState(db: PrismaClient, userId: string, state: State) {
  const ids = new Map<string, string>();
  const id = (old: string) => ids.get(old) ?? ids.set(old, randomUUID()).get(old)!;
  const own = <T extends { id: string; projectId: string }>(x: T): T => ({
    ...x,
    id: id(x.id),
    projectId: id(x.projectId),
  });
  await db.$transaction(
    async (tx) => {
      await tx.$queryRaw`select 1 from "User" where "id" = ${userId} for update`;
      if (await tx.project.count({ where: { userId } })) {
        throw new Error("This account already has projects.");
      }
      await write(tx, userId, {
        timeZone: state.timeZone,
        projects: { put: state.projects.map((p) => ({ ...p, id: id(p.id) })), remove: [] },
        periods: { put: state.periods.map(own), remove: [] },
        entries: { put: state.entries.map(own), remove: [] },
        timer: state.timer && { ...state.timer, projectId: id(state.timer.projectId) },
      });
    },
    { timeout: 60_000 },
  );
}
