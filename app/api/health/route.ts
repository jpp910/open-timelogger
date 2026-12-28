import { prisma } from "@/server/data/db";

// Health check for the host: the app answers and so does the database. Says nothing about
// people.
export async function GET() {
  try {
    await prisma.$queryRaw`select 1`;
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
