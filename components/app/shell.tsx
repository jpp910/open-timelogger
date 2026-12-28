"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Square } from "lucide-react";
import { AppLogo } from "@/components/common/app-logo";
import { Button } from "@/components/ui/button";
import { Link, usePathname } from "@/i18n/navigation";
import type { AppPathname } from "@/i18n/routing";
import { clock } from "@/lib/format/hours";
import { cn } from "@/lib/utils";
import { Num } from "./parts";
import { useApp } from "./provider";
import { RunningTimerProvider, useRunningTimer } from "./running-timer";
import { useElapsed } from "./timer";

const TABS = [
  { href: "/hours", key: "hours" },
  { href: "/projects", key: "projects" },
  { href: "/costs", key: "costs" },
] as const;

/** Top bar: the three areas and the menu of the account (which the demo does not have). */
export function Shell({ menu, children }: { menu?: React.ReactNode; children: React.ReactNode }) {
  const t = useTranslations("Nav");
  const pathname = usePathname() as AppPathname;
  return (
    <>
      <header className="sticky top-0 z-30 border-b bg-card">
        <a
          href="#content"
          className="sr-only z-50 rounded-md bg-card p-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          {t("skip")}
        </a>
        <div className="mx-auto flex h-14 max-w-[1120px] items-center gap-2 px-3 md:gap-4 md:px-8">
          <Link
            href="/hours"
            aria-label="time logger"
            className="rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <AppLogo className="max-sm:[&>span]:hidden" />
          </Link>
          <nav aria-label={t("label")} className="mr-auto ml-1 flex gap-0.5 md:ml-4 md:gap-1">
            {TABS.map(({ href, key }) => (
              <Link
                key={key}
                href={href}
                aria-current={pathname === href ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center rounded-full px-3 font-medium text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 md:px-4",
                  pathname === href && "bg-blue-tint font-bold text-primary hover:bg-blue-tint",
                )}
              >
                {t(key)}
              </Link>
            ))}
          </nav>
          {menu}
        </div>
      </header>
      <RunningTimerProvider>
        {pathname !== "/hours" && <TimerBar />}
        {children}
      </RunningTimerProvider>
      <TitleClock />
    </>
  );
}

/** On the other screens, the running stopwatch stays in sight. */
function TimerBar() {
  const t = useTranslations("Nav");
  const hours = useTranslations("Hours");
  const { project } = useApp();
  const { timer, stop, ending } = useRunningTimer();
  const seconds = useElapsed();
  if (!timer) return null;
  return (
    <div
      role="region"
      aria-label={t("timer")}
      className="sticky top-14 z-20 border-b bg-green-tint"
    >
      <div className="mx-auto flex h-12 max-w-[1120px] items-center gap-3 px-4 md:px-8">
        <Num className="text-success-strong">{seconds === null ? "" : clock(seconds)}</Num>
        <Link href="/hours" className="min-w-0 flex-1 truncate underline-offset-4 hover:underline">
          {timer.description || project(timer.projectId)?.name}
        </Link>
        <Button
          variant="outline"
          className="h-10 gap-2 bg-card px-4"
          disabled={ending}
          onClick={() => void stop(seconds)}
        >
          <Square aria-hidden className="size-3 fill-current" />
          {hours("stop")}
        </Button>
      </div>
    </div>
  );
}

/** The time counted, in the browser's tab. */
function TitleClock() {
  const seconds = useElapsed();
  const pathname = usePathname();
  const t = useTranslations("Nav");
  const tab = TABS.find((x) => x.href === pathname);
  const text = seconds === null ? null : clock(seconds).slice(0, 5);
  useEffect(() => {
    if (!tab) return;
    document.title = `${text ? `${text} · ` : ""}${t(tab.key)} · time logger`;
  }, [text, tab, t]);
  return null;
}
