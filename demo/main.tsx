import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { IntlProvider, useTranslations } from "use-intl";
import * as z from "zod";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@/app/globals.css";
import { CostsScreen } from "@/components/app/costs-screen";
import { HoursScreen } from "@/components/app/hours-screen";
import { ProjectsScreen } from "@/components/app/projects-screen";
import { AppProvider } from "@/components/app/provider";
import { Shell } from "@/components/app/shell";
import { LocaleSwitcher } from "@/components/common/locale-switcher";
import { notify, Toaster } from "@/components/common/toaster";
import { Button } from "@/components/ui/button";
import en from "@/messages/en.json";
import pt from "@/messages/pt.json";
import { browserApi } from "./browser-api";
import { getLanguage, useLanguage } from "./language";
import { go, useRoute } from "./route";

const CODE = "https://github.com/jpp-works/open-timelogger";

// The page's policy does not allow code made on the fly.
z.config({ jitless: true });

const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const storage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};
const demo = browserApi({ storage: storage(), timeZone, language: getLanguage });

const SCREENS: Record<string, () => React.ReactNode> = {
  "/projects": ProjectsScreen,
  "/costs": CostsScreen,
};

function Demo() {
  const language = useLanguage();
  const [initial, setInitial] = useState(demo.base);
  const [round, setRound] = useState(0);
  useEffect(() => {
    document.documentElement.lang = language === "pt" ? "pt-PT" : "en";
  }, [language]);
  const reset = () => {
    demo.reset();
    setInitial(demo.base());
    setRound((n) => n + 1);
    go("/hours", { replace: true });
  };
  return (
    <IntlProvider locale={language} messages={language === "pt" ? pt : en} timeZone={timeZone}>
      {/* A new round starts from zero: nothing of the previous samples stays on screen. */}
      <AppProvider key={round} api={demo.api} initial={initial} onSignedOut={() => {}}>
        <Banner onReset={reset} />
        <Shell menu={<LocaleSwitcher />}>
          <Current />
        </Shell>
      </AppProvider>
      <Toaster />
    </IntlProvider>
  );
}

function Current() {
  const Screen = SCREENS[useRoute().pathname] ?? HoursScreen;
  return <Screen />;
}

function Banner({ onReset }: { onReset: () => void }) {
  const t = useTranslations("Demo");
  return (
    <div role="region" aria-label="Demo" className="bg-primary text-primary-foreground">
      <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-x-4 px-4 py-1.5 text-xs md:px-8">
        <p className="flex-1 basis-64 py-1">{t("banner")}</p>
        <Button
          variant="link"
          className="h-10 px-0 text-xs text-primary-foreground underline"
          onClick={() => {
            onReset();
            notify("done", t("resetDone"));
          }}
        >
          {t("reset")}
        </Button>
        <a href={CODE} className="flex h-10 items-center underline underline-offset-4">
          {t("code")}
        </a>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Demo />);
