import { beforeEach, expect, it, vi } from "vitest";
import { cancelInviteAction, inviteAction, setDisabledAction } from "@/server/actions/account";
import { createInvite } from "@/server/data/accounts";
import { resetTestDb, testDb as db } from "./db";

const session = vi.hoisted(() => ({ isAdmin: false }));
vi.mock("@/server/data/db", async () => ({ prisma: (await import("./db")).testDb }));
vi.mock("@/i18n/navigation", () => ({ getPathname: () => "/pt/convite", redirect: vi.fn() }));
vi.mock("@/server/auth/session", () => ({
  getCtx: async () => ({ userId: "rui", locale: "pt", isAdmin: session.isAdmin }),
}));

beforeEach(async () => {
  await resetTestDb();
  for (const id of ["ana", "rui"]) {
    await db.user.create({ data: { id, name: id, email: `${id}@example.test`, isAdmin: true } });
  }
});

it("quem não é administrador não convida, não cancela convites nem desativa contas", async () => {
  const invite = { email: "nova@example.test", locale: "pt", isAdmin: false } as const;
  await createInvite(db, { ...invite, invitedBy: "ana" });
  const { id } = await db.invite.findFirstOrThrow();

  session.isAdmin = false;
  expect((await inviteAction({ email: "x@example.test", isAdmin: true })).ok).toBe(false);
  expect((await cancelInviteAction(id)).ok).toBe(false);
  expect((await setDisabledAction("ana", true)).ok).toBe(false);
  expect(await db.invite.count()).toBe(1);
  expect(await db.user.count({ where: { disabledAt: null } })).toBe(2);

  // The same requests, from an administrator, go through.
  session.isAdmin = true;
  expect((await cancelInviteAction(id)).ok).toBe(true);
  expect((await setDisabledAction("ana", true)).ok).toBe(true);
});
