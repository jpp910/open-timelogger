import { querySchema } from "@/core/api";
import { prisma } from "@/server/data/db";
import { answer } from "@/server/data/hours";
import { json, withSession } from "@/server/http";

/** Every reading of hours (core/api.ts), always of whoever is signed in. */
export async function GET(request: Request) {
  return withSession(async ({ userId }) => {
    const params = Object.fromEntries(new URL(request.url).searchParams);
    const query = querySchema.safeParse(params);
    if (!query.success) return json({ error: "invalidInput" }, 400);
    const data = await answer(prisma, userId, query.data);
    return data ? json(data) : json({ error: "notFound" }, 404);
  });
}
