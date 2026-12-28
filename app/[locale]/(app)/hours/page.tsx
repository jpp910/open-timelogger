import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { HoursScreen } from "@/components/app/hours-screen";
import { requireCtx } from "@/server/auth/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Hours"))("title") };
}

export default async function Page() {
  await requireCtx();
  return <HoursScreen />;
}
