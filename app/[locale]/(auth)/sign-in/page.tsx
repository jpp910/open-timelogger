import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { SignInForm } from "@/components/auth/sign-in-form";
import { redirect } from "@/i18n/navigation";
import { getCtx } from "@/server/auth/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Auth.signIn"))("title") };
}

export default async function SignInPage() {
  if (await getCtx()) redirect({ href: "/hours", locale: await getLocale() });
  const t = await getTranslations("Auth.signIn");
  const demo = process.env.DEMO_URL;
  return (
    <>
      <SignInForm />
      {demo && (
        <p className="flex flex-col items-center gap-1 text-center text-[13px]">
          <a href={demo} className="font-medium text-primary underline underline-offset-2">
            {t("demo")}
          </a>
          <span className="text-muted-foreground">{t("demoNote")}</span>
        </p>
      )}
    </>
  );
}
