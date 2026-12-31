"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Clock, Euro, Folder, Square } from "lucide-react";
import { AppLogo } from "@/components/common/app-logo";
import { Button } from "@/components/ui/button";
import { Link, usePathname } from "@/i18n/navigation";
import type { AppPathname } from "@/i18n/routing";
import { clock } from "@/lib/format/hours";
import { useKeyboardOpen } from "@/lib/use-keyboard-open";
import { cn } from "@/lib/utils";
import { Num } from "./parts";
import { useApp } from "./provider";
import { RunningTimerProvider, useRunningTimer } from "./running-timer";
import { useElapsed } from "./timer";

const TABS = [
  { href: "/hours", key: "hours", Icon: Clock },
  { href: "/projects", key: "projects", Icon: Folder },
  { href: "/costs", key: "costs", Icon: Euro },
] as const;

/**
 * Top bar: the three areas and the menu of the account (which the demo does not have). `banner` goes
 * under it and scrolls away with the page; the top bar and the running stopwatch stay.
 */
export function Shell({
  menu,
  banner,
  children,
}: {
  menu?: React.ReactNode;
  banner?: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useTranslations("Nav");
  const pathname = usePathname() as AppPathname;
  return (
    <>
      <header className="sticky top-0 z-30 border-b bg-card md:h-16">
        <a
          href="#content"
          className="sr-only z-50 rounded-md bg-card p-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          {t("skip")}
        </a>
        <div className="flex h-14 items-center gap-2 px-(--page-margin) md:h-full md:gap-4">
          <Link
            href="/hours"
            aria-label="timelogger"
            className="flex rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <AppLogo />
          </Link>
          <Tabs />
          <div className="ml-auto flex flex-none items-center gap-1">{menu}</div>
        </div>
      </header>
      {banner}
      <RunningTimerProvider>
        {pathname !== "/hours" && <TimerBar />}
        {children}
      </RunningTimerProvider>
      <TitleClock />
    </>
  );
}

/** The three areas: in the top bar and, on a phone, at the bottom of the screen with an icon. */
function Tabs() {
  const t = useTranslations("Nav");
  const pathname = usePathname() as AppPathname;
  const typing = useKeyboardOpen();
  return (
    <nav
      aria-label={t("label")}
      data-tab-bar
      className={cn(
        "flex gap-1 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:grid max-md:grid-cols-3 max-md:gap-0 max-md:border-t max-md:bg-card max-md:px-2 max-md:pt-1.5 max-md:pb-[calc(6px+env(safe-area-inset-bottom))] md:ml-4",
        // Some phones push the bar up with the keyboard, over the field being written.
        typing && "max-md:hidden",
      )}
    >
      {TABS.map(({ href, key, Icon }) => {
        const active = pathname === href;
        return (
          <Link
            key={key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center font-medium text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              "max-md:h-12 max-md:flex-col max-md:justify-center max-md:gap-0.5 max-md:rounded-md max-md:text-[11px] max-md:leading-4",
              // Looks 36 px high, as in Open Transcriber, and takes 40 px to press.
              "md:relative md:h-9 md:rounded-full md:px-4 md:after:absolute md:after:inset-x-0 md:after:-inset-y-0.5 md:hover:bg-muted",
              active && "font-bold text-primary md:bg-primary-tint md:hover:bg-primary-tint",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "inline-flex h-7 w-14 items-center justify-center rounded-full md:hidden",
                active && "bg-primary-tint",
              )}
            >
              <Icon className="size-[18px]" strokeWidth={1.75} />
            </span>
            {t(key)}
          </Link>
        );
      })}
    </nav>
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
      className="sticky top-14 z-20 border-b bg-green-tint md:top-16"
    >
      <div className="mx-auto flex h-12 max-w-[1120px] items-center gap-3 px-(--page-margin)">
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
    document.title = `${text ? `${text} · ` : ""}${t(tab.key)} · timelogger`;
  }, [text, tab, t]);
  return null;
}
