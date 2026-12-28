import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { InviteForm } from "@/components/auth/invite-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Auth.invite"))("title") };
}

export default function InvitePage() {
  return <InviteForm />;
}
