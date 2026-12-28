import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { IntlProvider, useFormatter, useTranslations } from "use-intl";
import * as z from "zod";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@/app/globals.css";
import { CostsScreen } from "@/components/app/costs-screen";
import { HoursScreen } from "@/components/app/hours-screen";
import { ProjectsScreen } from "@/components/app/projects-screen";
import { AppProvider, useApp } from "@/components/app/provider";
import { Shell } from "@/components/app/shell";
import { LocaleSwitcher } from "@/components/common/locale-switcher";
import { Toaster } from "@/components/common/toaster";
import { Button } from "@/components/ui/button";
import type { Base } from "@/core/api";
import { useLanguage } from "@/demo/language";
import { useRoute } from "@/demo/route";
import { serverApi } from "@/lib/server-api";
import { cn } from "@/lib/utils";
import en from "@/messages/en.json";
import pt from "@/messages/pt.json";
import type { Status } from "./server";

// The PC edition: the app's screens, with the hours in a file of this computer (docs/LOCAL.md).

// The page's policy does not allow code made on the fly.
z.config({ jitless: true });

const ASK_MS = 5_000;

/** How the program is, asked again and again. `"stopped"`: it does not answer. */
function useStatus() {
  const [status, setStatus] = useState<Status | "stopped" | null>(null);
  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      let next: Status | "stopped" = "stopped";
      try {
        const response = await fetch("/api/status", { signal: AbortSignal.timeout(ASK_MS) });
        if (response.ok) next = (await response.json()) as Status;
      } catch {
        // Nobody answers.
      }
      if (!current) return;
      setStatus(next);
      timer = setTimeout(ask, ASK_MS);
    };
    void ask();
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, []);
  return status;
}

function Notice({ urgent, children }: { urgent: boolean; children: React.ReactNode }) {
  return (
    <div
      role={urgent ? "alert" : "status"}
      className={cn(urgent ? "bg-destructive text-primary-foreground" : "bg-amber-tint")}
    >
      <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-x-4 px-4 py-2 text-sm font-medium md:px-8">
        {children}
      </div>
    </div>
  );
}

function StatusNotice({ status, timer }: { status: Status | "stopped" | null; timer: boolean }) {
  const t = useTranslations("Local");
  const format = useFormatter();
  const first = useRef<string | null>(null);
  const [old, setOld] = useState(false);
  const version = status && status !== "stopped" ? status.version : null;
  useEffect(() => {
    if (!version) return;
    first.current ??= version;
    setOld(first.current !== version);
  }, [version]);

  if (!status) return null;
  if (status === "stopped") {
    return (
      <Notice urgent>
        <p className="py-1">
          {t("stopped")} {timer && t("stoppedTimer")}
        </p>
      </Notice>
    );
  }
  const { state, lastAt } = status.backup;
  const last = lastAt
    ? t("lastCopy", {
        date: format.dateTime(new Date(lastAt), { dateStyle: "medium", timeStyle: "short" }),
      })
    : t("noCopy");
  if (status.problem) {
    return (
      <Notice urgent>
        <p className="py-1">
          {t(status.problem)} {last}
        </p>
      </Notice>
    );
  }
  return (
    <>
      {old && (
        <Notice urgent={false}>
          <p>{t("newVersion")}</p>
          <Button
            variant="link"
            className="h-10 px-0 text-sm underline"
            onClick={() => window.location.reload()}
          >
            {t("reload")}
          </Button>
        </Notice>
      )}
      {status.clockBehind && (
        <Notice urgent={false}>
          <p className="py-1">{t("clockBehind")}</p>
        </Notice>
      )}
      {state !== "ok" && (
        <Notice urgent={false}>
          <p className="py-1">
            {state === "off" && t("backupOff")}
            {state === "unreachable" && `${t("backupUnreachable")} ${last}`}
            {state === "failed" && `${t("backupFailed")} ${last}`}
          </p>
        </Notice>
      )}
    </>
  );
}

const SCREENS: Record<string, () => React.ReactNode> = {
  "/projects": ProjectsScreen,
  "/costs": CostsScreen,
};

function Current() {
  const Screen = SCREENS[useRoute().pathname] ?? HoursScreen;
  return <Screen />;
}

const working = (status: Status | "stopped" | null) =>
  status !== null && status !== "stopped" && !status.problem;

/** Inside the app: when the program is back, the screen asks for everything again. */
function Watch({ status }: { status: Status | "stopped" | null }) {
  const { base, refresh } = useApp();
  const well = working(status);
  const before = useRef(well);
  useEffect(() => {
    if (well && !before.current) void refresh();
    before.current = well;
  }, [well, refresh]);
  return <StatusNotice status={status} timer={base.timer !== null} />;
}

function Local() {
  const status = useStatus();
  const [initial, setInitial] = useState<Base | null>(null);
  const well = working(status);
  const t = useTranslations("Local");
  useEffect(() => {
    if (initial || !well) return;
    serverApi.query({ type: "base" }).then(setInitial, () => undefined);
  }, [initial, well, status]);
  const signedOut = useCallback(() => undefined, []);

  if (!initial) {
    return (
      <>
        <StatusNotice status={status} timer={false} />
        {(!status || well) && (
          <p className="p-8 text-center text-muted-foreground">{t("loading")}</p>
        )}
      </>
    );
  }
  return (
    <AppProvider api={serverApi} initial={initial} onSignedOut={signedOut}>
      <Watch status={status} />
      <Shell menu={<LocaleSwitcher />}>
        <Current />
      </Shell>
    </AppProvider>
  );
}

function Page() {
  const language = useLanguage();
  useEffect(() => {
    document.documentElement.lang = language === "pt" ? "pt-PT" : "en";
  }, [language]);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <IntlProvider locale={language} messages={language === "pt" ? pt : en} timeZone={timeZone}>
      <Local />
      <Toaster />
    </IntlProvider>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
