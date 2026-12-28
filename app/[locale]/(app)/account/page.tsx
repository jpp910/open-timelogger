import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AccountScreen } from "@/components/app/account-screen";
import { requireCtx } from "@/server/auth/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Account"))("title") };
}

export default async function Page() {
  const { name, email } = await requireCtx();
  return <AccountScreen person={{ name, email }} />;
}
