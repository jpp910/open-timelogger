import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["pt", "en"],
  defaultLocale: "pt",
  localePrefix: "always",
  // URLs translated per language. The key is the folder in app/[locale].
  pathnames: {
    "/": "/",
    "/sign-in": { pt: "/entrar", en: "/sign-in" },
    "/code": { pt: "/codigo", en: "/code" },
    "/recover": { pt: "/recuperar", en: "/recover" },
    "/reset-password": { pt: "/repor-password", en: "/reset-password" },
    "/invite": { pt: "/convite", en: "/invite" },
    "/privacy": { pt: "/privacidade", en: "/privacy" },
    "/hours": { pt: "/horas", en: "/hours" },
    "/projects": { pt: "/projetos", en: "/projects" },
    "/costs": { pt: "/custos", en: "/costs" },
    "/account": { pt: "/conta", en: "/account" },
    "/people": { pt: "/pessoas", en: "/people" },
  },
});

export type AppLocale = (typeof routing.locales)[number];
export type AppPathname = keyof typeof routing.pathnames;

export const toLocale = (value: unknown): AppLocale =>
  routing.locales.find((l) => l === value) ?? routing.defaultLocale;
