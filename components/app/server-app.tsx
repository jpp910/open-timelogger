"use client";

import { useCallback } from "react";
import { CircleUser } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Base } from "@/core/api";
import { getPathname, Link } from "@/i18n/navigation";
import { serverApi } from "@/lib/server-api";
import { signOutAction } from "@/server/actions/auth";
import { AppProvider } from "./provider";
import { Shell } from "./shell";

/** The app with the server's hours and the account menu. */
export function ServerApp({
  initial,
  person,
  children,
}: {
  initial: Base;
  person: { name: string; email: string; isAdmin: boolean };
  children: React.ReactNode;
}) {
  const locale = useLocale();
  const onSignedOut = useCallback(
    // A full load: nothing of the previous session stays in memory.
    () => window.location.assign(getPathname({ href: "/sign-in", locale })),
    [locale],
  );
  return (
    <AppProvider api={serverApi} initial={initial} onSignedOut={onSignedOut}>
      <Shell menu={<AccountMenu person={person} />}>{children}</Shell>
    </AppProvider>
  );
}

function AccountMenu({ person }: { person: { name: string; email: string; isAdmin: boolean } }) {
  const t = useTranslations("Nav");
  const locale = useLocale();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="size-11" aria-label={t("menu")}>
          <CircleUser aria-hidden className="size-6" strokeWidth={1.5} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="flex flex-col px-2 py-1.5">
          <span className="truncate font-medium text-foreground">{person.name}</span>
          <span className="truncate text-xs text-muted-foreground">{person.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="h-11">
          <Link href="/account">{t("account")}</Link>
        </DropdownMenuItem>
        {person.isAdmin && (
          <DropdownMenuItem asChild className="h-11">
            <Link href="/people">{t("people")}</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild className="h-11">
          <Link href="/privacy">{t("privacy")}</Link>
        </DropdownMenuItem>
        <DropdownMenuItem className="h-11" onSelect={() => void signOutAction(locale)}>
          {t("signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
