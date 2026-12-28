import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthMessage } from "@/components/auth/auth-card";
import { PasswordForm } from "@/components/auth/password-form";
import { resetPasswordAction } from "@/server/actions/auth";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Auth.reset"))("title") };
}

/** The recovery email leads here with ?token=… or, if it is no longer valid, ?error=…. */
export default async function ResetPasswordPage({
  searchParams,
}: PageProps<"/[locale]/reset-password">) {
  const [params, t] = await Promise.all([searchParams, getTranslations("Auth.reset")]);
  const token = typeof params.token === "string" ? params.token : null;
  if (!token || params.error) {
    return (
      <AuthMessage
        title={t("invalidTitle")}
        description={t("invalidDescription")}
        cta={{ href: "/recover", label: t("invalidCta") }}
      />
    );
  }
  return (
    <PasswordForm
      title={t("title")}
      submitLabel={t("submit")}
      action={resetPasswordAction.bind(null, token)}
      success={{
        title: t("doneTitle"),
        description: t("doneDescription"),
        cta: { href: "/sign-in", label: t("doneCta") },
      }}
    />
  );
}
