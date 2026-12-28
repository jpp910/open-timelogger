import { requestSchema } from "@/core/commands";
import { prisma } from "@/server/data/db";
import { runCommand } from "@/server/data/hours";
import { json, sameOrigin, withSession } from "@/server/http";

/** Every change to hours, projects and periods (core/commands.ts). */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ ok: false, error: "invalidInput" }, 403);
  return withSession(async ({ userId }) => {
    const body = (await request.json().catch(() => null)) as {
      command?: unknown;
      preview?: unknown;
    } | null;
    const command = requestSchema.safeParse(body?.command);
    if (!command.success) return json({ ok: false, error: "invalidInput" }, 400);
    return json(
      await runCommand(prisma, userId, command.data, { preview: body?.preview === true }),
    );
  });
}
