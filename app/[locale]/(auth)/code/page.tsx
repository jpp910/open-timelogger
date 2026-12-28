import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { CodeForm } from "@/components/auth/code-form";
import { redirect } from "@/i18n/navigation";
import { CODE_HINT_COOKIE } from "@/server/auth/names";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Auth.code"))("title") };
}

export default async function CodePage() {
  const hint = (await cookies()).get(CODE_HINT_COOKIE)?.value;
  if (!hint) redirect({ href: "/sign-in", locale: await getLocale() });
  return <CodeForm emailHint={hint!} />;
}
