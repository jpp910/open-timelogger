import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { RotateCcw } from "lucide-react";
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
        <Shell
          menu={
            <>
              <LocaleSwitcher />
              <ResetIcon onReset={reset} />
            </>
          }
          banner={<Banner onReset={reset} />}
        >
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

/** Starts over and says so. */
function useReset(onReset: () => void) {
  const t = useTranslations("Demo");
  return () => {
    onReset();
    notify("done", t("resetDone"));
  };
}

/** On a phone the banner has a single line: starting over is in the top bar. */
function ResetIcon({ onReset }: { onReset: () => void }) {
  const t = useTranslations("Demo");
  return (
    <Button
      variant="ghost"
      className="size-10 text-muted-foreground md:hidden"
      aria-label={t("reset")}
      onClick={useReset(onReset)}
    >
      <RotateCcw aria-hidden className="size-[18px]" strokeWidth={1.75} />
    </Button>
  );
}

function Banner({ onReset }: { onReset: () => void }) {
  const t = useTranslations("Demo");
  return (
    <div
      role="region"
      aria-label={t("tag")}
      className="flex items-center justify-center gap-x-4 border-b bg-status-tint px-(--page-margin) text-sm md:h-[51px] max-md:justify-between max-md:gap-x-3 max-md:text-xs"
    >
      <span className="inline-flex h-5 items-center rounded-full bg-primary px-2 text-xs font-semibold text-primary-foreground max-md:hidden">
        {t("tag")}
      </span>
      <p>{t("banner")}</p>
      <a
        href={CODE}
        className="flex h-10 flex-none items-center rounded-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {t("code")}
      </a>
      <Button
        variant="link"
        className="h-10 px-0 font-medium text-primary max-md:hidden"
        onClick={useReset(onReset)}
      >
        {t("reset")}
      </Button>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Demo />);
