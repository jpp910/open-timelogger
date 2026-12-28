import { useTranslations } from "next-intl";
import { AppLogo } from "@/components/common/app-logo";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export default function NotFound() {
  const t = useTranslations("NotFound");
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-8 text-center">
      <AppLogo size="auth" className="mb-4" />
      <h1 className="text-xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground">{t("description")}</p>
      <Button asChild className="h-11">
        <Link href="/">{t("back")}</Link>
      </Button>
    </main>
  );
}
