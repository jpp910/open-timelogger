"use client";

import { useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing, type AppLocale } from "@/i18n/routing";
import { SegmentedControl } from "./segmented-control";

/** PT/EN. `save` keeps the choice in the account; without it only the address changes. */
export function LocaleSwitcher({ save }: { save?: (locale: AppLocale) => Promise<void> }) {
  const t = useTranslations("LocaleSwitcher");
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const change = (next: AppLocale) =>
    startTransition(async () => {
      await save?.(next);
      // Keeps what follows "?" (the recovery link) and "#" (the invitation).
      const query = Object.fromEntries(new URLSearchParams(window.location.search));
      const { hash } = window.location;
      router.replace({ pathname, query, hash } as Parameters<typeof router.replace>[0], {
        locale: next,
      });
    });

  return (
    <SegmentedControl
      label={t("label")}
      value={locale}
      options={routing.locales.map((value) => ({ value, label: t(value) }))}
      onChange={change}
      disabled={pending}
    />
  );
}
