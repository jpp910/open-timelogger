import path from "node:path";
import type { Answers, CommandResult, Query } from "@/core/api";
import type { Command } from "@/core/commands";
import type { State } from "@/core/types";
import { answerFrom, runOn } from "@/core/whole-state";
import { readState, writeNew, writeState, toText } from "./state-file";

export const HOURS = "hours.json";

/** An empty file of hours. Only the installation does this, and never over another one. */
export async function createHours(folder: string, timeZone: string, now = new Date()) {
  const state: State = { timeZone, projects: [], periods: [], entries: [], timer: null };
  await writeNew(path.join(folder, HOURS), toText(state, now.toISOString()));
}

/** The hours in `folder`. Always read from the disk, and one request at a time. */
export function openStore(folder: string, now = () => new Date()) {
  const file = path.join(folder, HOURS);
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(job: () => Promise<T>): Promise<T> => {
    const mine = last.then(job);
    last = mine.catch(() => undefined);
    return mine;
  };

  const execute = async (command: Command, preview = false): Promise<CommandResult> => {
    const { state } = await readState(file);
    const done = runOn(state, command, now().toISOString());
    if (done.state && !preview) await writeState(file, done.state, now().toISOString());
    return done.result;
  };

  return {
    run: (command: Command, preview = false) => inTurn(() => execute(command, preview)),
    answer: (query: Query): Promise<Answers[Query["type"]] | null> =>
      inTurn(async () => {
        if (query.type === "base") await execute({ type: "periods.ensure" });
        return answerFrom((await readState(file)).state, query, now().toISOString());
      }),
    /** The file as it is, already checked. */
    read: () => inTurn(() => readState(file)),
    /** Everything asked for until now is done. */
    settled: () => inTurn(async () => undefined),
  };
}
export type Store = ReturnType<typeof openStore>;
