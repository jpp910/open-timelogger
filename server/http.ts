import "server-only";
import { getCtx, type Ctx } from "./auth/session";

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** A change must come from the app's own pages: another site can neither set this nor read it. */
export function sameOrigin(request: Request) {
  const own = process.env.BETTER_AUTH_URL;
  return Boolean(own) && request.headers.get("origin") === new URL(own!).origin;
}

/** Runs `work` for whoever has a session; everyone else gets 401. */
export async function withSession(work: (ctx: Ctx) => Promise<Response>): Promise<Response> {
  const ctx = await getCtx();
  return ctx ? work(ctx) : json({ error: "signedOut" }, 401);
}
