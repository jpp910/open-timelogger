import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getCtx } from "@/server/auth/session";

export default async function StartPage() {
  const ctx = await getCtx();
  if (ctx) redirect({ href: "/hours", locale: ctx.locale });
  redirect({ href: "/sign-in", locale: await getLocale() });
}
