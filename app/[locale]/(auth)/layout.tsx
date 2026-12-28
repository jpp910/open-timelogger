import { useTranslations } from "next-intl";
import { AppLogo } from "@/components/common/app-logo";
import { LocaleSwitcher } from "@/components/common/locale-switcher";
import { Link } from "@/i18n/navigation";

/** Sign-in screens: the logo above a centred card. */
export default function AuthLayout({ children }: LayoutProps<"/[locale]">) {
  const t = useTranslations("Nav");
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-8 px-4 py-12">
      <AppLogo size="auth" />
      {children}
      <div className="flex items-center gap-4 text-[13px]">
        <LocaleSwitcher />
        <Link href="/privacy" className="text-muted-foreground underline-offset-4 hover:underline">
          {t("privacy")}
        </Link>
      </div>
    </main>
  );
}
