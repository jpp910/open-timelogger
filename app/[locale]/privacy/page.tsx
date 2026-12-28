import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AppLogo } from "@/components/common/app-logo";
import { LocaleSwitcher } from "@/components/common/locale-switcher";
import { Link } from "@/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Privacy"))("title") };
}

const SECTIONS = ["what", "why", "who", "services", "time", "rights", "cookies"] as const;

export default async function PrivacyPage() {
  const t = await getTranslations("Privacy");
  const contact = process.env.PRIVACY_CONTACT;
  const hosting = process.env.PRIVACY_HOSTING;
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-10">
      <div className="flex items-center justify-between">
        <Link href="/" aria-label="time logger">
          <AppLogo />
        </Link>
        <LocaleSwitcher />
      </div>
      <h1 className="text-display">{t("title")}</h1>
      <p className="text-[15px] leading-6">{t("intro")}</p>
      {SECTIONS.map((section) => (
        <section key={section} className="flex flex-col gap-1.5">
          <h2 className="text-base font-semibold">{t(`${section}Title`)}</h2>
          <p className="text-[15px] leading-6">{t(section)}</p>
          {section === "services" && hosting && (
            <p className="text-[15px] leading-6">{t("hosting", { hosting })}</p>
          )}
          {section === "rights" && (
            <p className="text-[15px] leading-6">
              {contact ? t("contact", { contact }) : t("contactAdmin")}
            </p>
          )}
        </section>
      ))}
    </main>
  );
}
