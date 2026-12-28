"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export default function ScreenError({ error, reset }: { error: Error; reset: () => void }) {
  const t = useTranslations("GlobalError");
  useEffect(() => console.error(error), [error]);
  return (
    <main className="flex flex-col items-center gap-4 px-8 py-24 text-center">
      <h1 className="text-xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground">{t("description")}</p>
      <Button className="h-11" onClick={reset}>
        {t("retry")}
      </Button>
    </main>
  );
}
