import type { ComponentProps } from "react";
import type { AppLocale } from "@/i18n/routing";
import { setLanguage } from "./language";
import { useRoute } from "./route";

// What the screens use from i18n/navigation.ts, without Next.

type Href = string | { pathname: string; query?: Record<string, string> };

const toRoute = (href: Href) =>
  typeof href === "string"
    ? href
    : `${href.pathname}${href.query ? `?${new URLSearchParams(href.query)}` : ""}`;

export function Link({ href, ...props }: Omit<ComponentProps<"a">, "href"> & { href: Href }) {
  return <a {...props} href={`#${toRoute(href)}`} />;
}

export const usePathname = () => useRoute().pathname;

/** Only the language switcher uses it: the place stays, the language changes. */
export const useRouter = () => ({
  replace: (_to: unknown, { locale }: { locale: AppLocale }) => setLanguage(locale),
});
