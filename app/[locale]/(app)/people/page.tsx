import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PeopleScreen } from "@/components/app/people-screen";
import { requireCtx } from "@/server/auth/session";
import { listAccounts } from "@/server/data/accounts";
import { prisma } from "@/server/data/db";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("People"))("title") };
}

export default async function Page() {
  const { userId } = await requireCtx({ admin: true });
  return <PeopleScreen {...await listAccounts(prisma)} me={userId} />;
}
