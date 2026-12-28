import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Command } from "@/core/commands";
import { sampleState } from "@/core/sample";
import {
  acceptInvite,
  createInvite,
  deleteAccount,
  findInvite,
  setDisabled,
} from "@/server/data/accounts";
import { answer, exportAccount, runCommand } from "@/server/data/hours";
import { writeState } from "@/server/data/import";
import { auth } from "@/server/auth/better-auth";
import { originOf, takeLoginAttempt } from "@/server/auth/login-attempts";
import { cleanup } from "@/server/jobs/cleanup";
import { resetTestDb, testDb as db } from "./db";

// The sign-in library uses the app's own client: here, the test database.
vi.mock("@/server/data/db", async () => ({ prisma: (await import("./db")).testDb }));

const NOW = new Date("2026-12-22T12:00:00Z");
const at = (now: string) => ({ now: new Date(now) });
const day = { from: "2026-01-01", to: "2027-12-31" };

async function person(id: string, isAdmin = false) {
  await db.user.create({ data: { id, name: id, email: `${id}@example.test`, isAdmin } });
}
const run = (userId: string, command: Command, now = NOW) =>
  runCommand(db, userId, command, { now });
const newProject = (code: string): Command => ({
  type: "project.create",
  code,
  name: code,
  color: "navy",
  billable: true,
  notes: "",
  autoPeriods: true,
  period: { start: "2026-11-21", end: "2026-12-20", rateCents: 4500, plannedMinutes: null },
});
const base = async (userId: string, now = NOW) =>
  (await answer(db, userId, { type: "base" }, now))!;
const entries = async (userId: string) => (await answer(db, userId, { type: "entries", ...day }))!;

beforeEach(async () => {
  await resetTestDb();
  await person("ana", true);
  await person("rui");
});

describe("cada pessoa só chega às suas horas", () => {
  beforeEach(async () => {
    for (const id of ["ana", "rui"]) {
      await writeState(db, id, sampleState(NOW.toISOString(), "Europe/Lisbon"));
    }
    await run("rui", {
      type: "timer.start",
      projectId: (await base("rui")).projects[0]!.id,
      description: "Do Rui",
      billable: true,
    });
  });

  it("nada do que a Ana lê é do Rui, em nenhuma pergunta", async () => {
    const rui = await base("rui");
    const his = rui.projects[0]!.id;
    const ana = await base("ana");
    const ids = new Set(ana.projects.map((p) => p.id));
    expect(ana.timer).toBeNull();
    expect(ana.periods.every((p) => ids.has(p.projectId))).toBe(true);
    expect((await entries("ana")).every((e) => ids.has(e.projectId))).toBe(true);
    expect(await answer(db, "ana", { type: "entries", ...day, projectId: his })).toEqual([]);
    expect(await answer(db, "ana", { type: "summary", projectId: his })).toBeNull();
    expect(
      await answer(db, "ana", { type: "csv", periodId: rui.periods[0]!.id, language: "pt" }),
    ).toBeNull();
    const file = JSON.stringify(await exportAccount(db, "ana"));
    for (const id of [his, rui.periods[0]!.id, (await entries("rui"))[0]!.id, "rui"]) {
      expect(file).not.toContain(id);
    }
  });

  it("nenhum comando da Ana altera nada do Rui", async () => {
    const snapshot = async () => JSON.stringify([await base("rui"), await entries("rui")]);
    const before = await snapshot();
    const rui = await base("rui");
    const project = rui.projects[0]!.id;
    const open = rui.periods.find((p) => p.projectId === project && !p.invoiced)!;
    const closed = rui.periods.find((p) => p.invoiced)!;
    const entry = (await entries("rui")).at(-1)!.id;
    const own = (await entries("ana")).at(-1)!;
    const range = { start: "2026-01-01", end: "2026-01-31", rateCents: 1, plannedMinutes: null };
    const work = {
      day: "2026-12-21",
      start: "09:00",
      end: "10:00",
      description: "x",
      billable: true,
    };
    const { period: _period, ...fields } = newProject("X") as Extract<
      Command,
      { type: "project.create" }
    >;
    const attacks: Command[] = [
      { ...fields, type: "project.update", id: project },
      { type: "project.archive", id: project, archived: true },
      { type: "project.delete", id: project },
      { type: "period.create", projectId: project, ...range },
      { type: "period.update", id: open.id, ...range, adjustNeighbours: true },
      { type: "period.delete", id: open.id },
      { type: "period.invoice", id: open.id },
      { type: "period.reopen", id: closed.id },
      { type: "timer.start", projectId: project, description: "", billable: true },
      { type: "entry.create", projectId: project, ...work },
      { type: "entry.update", id: entry, projectId: project, ...work },
      { type: "entry.update", id: own.id, projectId: project, ...work },
      { type: "entry.delete", id: entry },
    ];
    for (const command of attacks) {
      expect(await run("ana", command), command.type).toMatchObject({
        ok: false,
        error: "notFound",
      });
    }
    // These two only look at the timer of who asks.
    await run("ana", { type: "timer.stop", startedAt: rui.timer!.startedAt });
    await run("ana", { type: "timer.discard", startedAt: rui.timer!.startedAt });
    expect(await snapshot()).toBe(before);
  });

  it("a própria base de dados recusa um registo da Ana num projeto do Rui", async () => {
    const his = (await base("rui")).projects[0]!.id;
    const own = await db.entry.findFirstOrThrow({ where: { userId: "ana" } });
    await expect(db.entry.create({ data: { ...own, id: "x", projectId: his } })).rejects.toThrow();
  });

  it("apagar a conta do Rui leva tudo o que é dele e nada da Ana", async () => {
    const before = await db.entry.count({ where: { userId: "ana" } });
    expect(await deleteAccount(db, "rui")).toEqual({ ok: true });
    for (const table of [db.project, db.period, db.entry, db.timer] as unknown as {
      count: (a: object) => Promise<number>;
    }[]) {
      expect(await table.count({ where: { userId: "rui" } })).toBe(0);
    }
    expect(await db.entry.count({ where: { userId: "ana" } })).toBe(before);
    expect(await db.deletedAccount.count({ where: { userId: "rui" } })).toBe(1);
  });
});

describe("tudo ou nada", () => {
  it("dois cronómetros iniciados ao mesmo tempo: fica um", async () => {
    await run("ana", newProject("A"));
    const projectId = (await base("ana")).projects[0]!.id;
    const start: Command = { type: "timer.start", projectId, description: "", billable: true };
    const results = await Promise.all(Array.from({ length: 6 }, () => run("ana", start)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it("parar em dois dispositivos ao mesmo tempo cria um só registo", async () => {
    await run("ana", newProject("A"));
    const projectId = (await base("ana")).projects[0]!.id;
    await run("ana", { type: "timer.start", projectId, description: "", billable: true });
    const later = new Date("2026-12-22T13:00:00Z");
    const stop: Command = { type: "timer.stop", startedAt: NOW.toISOString() };
    await Promise.all([run("ana", stop, later), run("ana", stop, later), run("ana", stop, later)]);
    expect(await entries("ana")).toHaveLength(1);
  });

  it("abrir em dois separadores no dia novo cria cada período uma só vez", async () => {
    await run("ana", newProject("A"));
    const later = new Date("2027-02-22T12:00:00Z");
    await Promise.all([base("ana", later), base("ana", later), base("ana", later)]);
    const starts = (await base("ana", later)).periods.map((p) => p.start);
    expect(starts).toEqual(["2026-11-21", "2026-12-21", "2027-01-21", "2027-02-21"]);
  });

  it("ajustar um período com registos no vizinho grava datas e preços juntos", async () => {
    await run("ana", newProject("A"));
    const { projects, periods } = await base("ana");
    const projectId = projects[0]!.id;
    await run("ana", {
      type: "entry.create",
      projectId,
      day: "2026-12-20",
      start: "09:00",
      end: "10:00",
      description: "",
      billable: true,
    });
    const second = periods.find((p) => p.start === "2026-12-21")!;
    const command: Command = {
      type: "period.update",
      id: second.id,
      start: "2026-12-19",
      end: second.end,
      rateCents: 5000,
      plannedMinutes: null,
      adjustNeighbours: true,
    };
    const preview = await runCommand(db, "ana", command, {
      preview: true,
      ...at("2026-12-22T12:00:00Z"),
    });
    expect(preview).toMatchObject({
      ok: true,
      effect: { projectCents: { before: 4500, after: 5000 } },
    });
    expect((await entries("ana"))[0]!.rateCents).toBe(4500);
    expect(await run("ana", command)).toMatchObject({ ok: true });
    expect((await entries("ana"))[0]!.rateCents).toBe(5000);
    expect((await base("ana")).periods.map((p) => [p.start, p.end])).toEqual([
      ["2026-11-21", "2026-12-18"],
      ["2026-12-19", "2027-01-20"],
    ]);
  });

  it("a base de dados recusa períodos sobrepostos, mesmo escritos à mão", async () => {
    await run("ana", newProject("A"));
    const [period] = await db.period.findMany();
    await expect(db.period.create({ data: { ...period!, id: "x" } })).rejects.toThrow(/overlap/);
  });
});

describe("contas", () => {
  const person2 = {
    name: "Eva",
    passwordHash: "x",
    locale: "pt",
    timeZone: "Europe/Lisbon",
  } as const;
  const invite = async (isAdmin = false) => {
    const made = await createInvite(db, {
      email: " Eva@Example.test ",
      locale: "pt",
      isAdmin,
      invitedBy: "ana",
    });
    if (!made.ok) throw new Error(made.error);
    return made.token;
  };

  it("um convite serve uma vez, mesmo com dois cliques ao mesmo tempo", async () => {
    const token = await invite();
    expect(await findInvite(db, token)).toMatchObject({ email: "eva@example.test" });
    const results = await Promise.all([
      acceptInvite(db, token, person2),
      acceptInvite(db, token, person2),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await findInvite(db, token)).toBeNull();
    expect(
      (await db.user.findUniqueOrThrow({ where: { email: "eva@example.test" } })).isAdmin,
    ).toBe(false);
  });

  it("expira ao fim de 7 dias, e um convite novo anula o anterior", async () => {
    const token = await invite();
    expect(await findInvite(db, token, new Date(Date.now() + 7 * 86_400_000 + 1000))).toBeNull();
    const second = await invite();
    expect(await findInvite(db, token)).toBeNull();
    expect(await findInvite(db, second)).not.toBeNull();
  });

  it("a base de dados não guarda o link do convite", async () => {
    const token = await invite();
    expect(JSON.stringify(await db.invite.findMany())).not.toContain(token);
  });

  it("só fica administrador quem foi convidado como tal, e isso fica registado", async () => {
    for (const isAdmin of [true, false]) {
      const email = `${isAdmin ? "chefe" : "outra"}@example.test`;
      const result = await createInvite(db, { email, locale: "pt", isAdmin, invitedBy: "ana" });
      const token = result.ok ? result.token : "";
      const person = { name: "X", passwordHash: "h", locale: "pt", timeZone: "UTC" } as const;
      await acceptInvite(db, token, person);
      expect((await db.user.findUniqueOrThrow({ where: { email } })).isAdmin).toBe(isAdmin);
    }
    expect(await db.auditLog.count({ where: { action: "invite.sentAdmin" } })).toBe(1);
  });

  it("fica sempre um administrador ativo", async () => {
    expect(await setDisabled(db, "ana", "ana", true)).toMatchObject({ error: "lastAdmin" });
    expect(await deleteAccount(db, "ana")).toMatchObject({ error: "lastAdmin" });
    expect(await setDisabled(db, "ana", "rui", true)).toEqual({ ok: true });
  });

  it("quem falha a password de outra pessoa só se bloqueia a si próprio", async () => {
    const attempt = (origin: string, now: number) =>
      takeLoginAttempt(db, origin, "rui@example.test", now);
    const results = [];
    for (let i = 0; i < 8; i++) results.push(await attempt("1.1.1.1", 1_000_000 + i));
    expect(results).toEqual([true, true, true, true, true, false, false, false]);
    expect(await attempt("2.2.2.2", 1_000_010)).toBe(true);
    // A minute later there is one more try, then two minutes of waiting.
    expect(await attempt("1.1.1.1", 1_061_000)).toBe(true);
    expect(await attempt("1.1.1.1", 1_122_000)).toBe(false);
    expect(await attempt("1.1.1.1", 1_182_000)).toBe(true);
  });

  it("um estranho não apaga os limites das tentativas ao abrir uma página", async () => {
    const old = { count: 5, lastRequest: BigInt(Date.now() - 10 * 60_000) };
    await db.attempt.create({ data: { id: "a", key: "login:x", ...old } });
    await db.rateLimit.create({ data: { id: "b", key: "x", ...old } });
    const visit = () =>
      auth.handler(
        new Request("http://localhost:3002/api/auth/reset-password/anything", {
          headers: { "x-real-ip": "9.9.9.9" },
        }),
      );
    await visit();
    // Better Auth cleans its own table when a visitor comes back after its window.
    await db.rateLimit.updateMany({
      where: { key: { contains: "9.9.9.9" } },
      data: { lastRequest: BigInt(Date.now() - 5 * 60_000) },
    });
    await visit();
    await vi.waitFor(async () => expect(await db.rateLimit.count({ where: { id: "b" } })).toBe(0));
    expect(await db.attempt.count({ where: { id: "a" } })).toBe(1);
  });

  it("em IPv6, a origem é a ligação e não cada endereço", () => {
    const from = (ip: string) => originOf(new Headers({ "x-real-ip": ip }));
    expect(from("2001:db8:1:2::1")).toBe(from("2001:0db8:1:2:aaaa:bbbb:cccc:dddd"));
    expect(from("2001:db8:1:2::1")).not.toBe(from("2001:db8:1:3::1"));
    expect(from("2001:db8::1")).toBe(from("2001:db8:0:0:9::"));
    expect(from("1.2.3.4")).toBe("1.2.3.4");
    expect(originOf(new Headers())).toBe("unknown");
  });

  it("vinte tentativas ao mesmo tempo contam todas", async () => {
    const tries = await Promise.all(
      Array.from({ length: 20 }, () =>
        takeLoginAttempt(db, "3.3.3.3", "rui@example.test", 5_000_000),
      ),
    );
    expect(tries.filter(Boolean)).toHaveLength(5);
  });

  it("a atividade desaparece ao fim de 12 meses", async () => {
    await db.auditLog.create({ data: { action: "signIn", at: new Date("2025-12-01") } });
    await db.auditLog.create({ data: { action: "signIn", at: new Date("2026-02-01") } });
    expect(await cleanup(db, NOW)).toEqual({ auditRemoved: 1 });
  });
});
