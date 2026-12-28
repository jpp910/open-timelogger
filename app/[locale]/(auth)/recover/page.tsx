import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { RecoverForm } from "@/components/auth/recover-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Auth.recover"))("title") };
}

export default function RecoverPage() {
  return <RecoverForm />;
}
