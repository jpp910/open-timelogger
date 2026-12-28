"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { intlLocale } from "@/lib/format/locale";
import en from "@/messages/en.json";
import pt from "@/messages/pt.json";
import "./globals.css";

// Replaces everything when the layout itself fails: no next-intl here.
export default function GlobalError({ error, reset }: { error: Error; reset: () => void }) {
  const locale = usePathname()?.startsWith("/en") ? "en" : "pt";
  const t = (locale === "en" ? en : pt).GlobalError;
  useEffect(() => console.error(error), [error]);
  return (
    <html lang={intlLocale[locale]}>
      <body>
        <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-8 text-center">
          <h1 className="text-xl font-semibold">{t.title}</h1>
          <p className="text-muted-foreground">{t.description}</p>
          <Button className="h-11" onClick={reset}>
            {t.retry}
          </Button>
        </main>
      </body>
    </html>
  );
}
