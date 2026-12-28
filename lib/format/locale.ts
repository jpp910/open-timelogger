import type { AppLocale } from "@/i18n/routing";

// Full locale for Intl (numbers, dates) and for the lang attribute of <html>. "pt" alone formats as
// in Brazil (12.450); pt-PT gives 12 450 €.
export const intlLocale: Record<AppLocale, string> = {
  pt: "pt-PT",
  en: "en-US",
};
