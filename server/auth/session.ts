import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { toLocale, type AppLocale } from "@/i18n/routing";
import { prisma } from "@/server/data/db";
import { auth } from "./better-auth";

export type Ctx = {
  userId: string;
  name: string;
  email: string;
  locale: AppLocale;
  isAdmin: boolean;
  timeZone: string;
};

/** Who is making the request, confirmed in the database (once per request). */
export const getCtx = cache(async (): Promise<Ctx | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const user = await prisma.user.findUnique({ where: { id: session.user.id } });
  if (!user || user.disabledAt) return null;
  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    locale: toLocale(user.locale),
    isAdmin: user.isAdmin,
    timeZone: user.timeZone,
  };
});

/** For the pages: without a session, to sign-in. */
export async function requireCtx({ admin = false } = {}): Promise<Ctx> {
  const [ctx, locale] = await Promise.all([getCtx(), getLocale()]);
  if (!ctx) return redirect({ href: "/sign-in", locale: toLocale(locale) }) as never;
  if (admin && !ctx.isAdmin) redirect({ href: "/hours", locale: toLocale(locale) });
  return ctx;
}
