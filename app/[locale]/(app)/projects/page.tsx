import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ProjectsScreen } from "@/components/app/projects-screen";
import { requireCtx } from "@/server/auth/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Projects"))("title") };
}

export default async function Page() {
  await requireCtx();
  return <ProjectsScreen />;
}
