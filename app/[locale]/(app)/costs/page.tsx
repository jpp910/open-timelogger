import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CostsScreen } from "@/components/app/costs-screen";
import { requireCtx } from "@/server/auth/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Costs"))("title") };
}

export default async function Page() {
  await requireCtx();
  return <CostsScreen />;
}
