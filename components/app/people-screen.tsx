"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { notify } from "@/components/common/toaster";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cancelInviteAction, inviteAction, setDisabledAction } from "@/server/actions/account";
import type { listAccounts } from "@/server/data/accounts";
import { Card, Confirm, Field, Screen, SwitchField, Tag } from "./parts";
import { useApp, useFormat } from "./provider";

type Accounts = Awaited<ReturnType<typeof listAccounts>>;

/** Who can sign in. No hours here, of anyone. */
export function PeopleScreen({ users, invites, me }: Accounts & { me: string }) {
  const t = useTranslations("People");
  const format = useFormat();
  const { day } = useApp();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [disabling, setDisabling] = useState<Accounts["users"][number] | null>(null);

  const invite = async () => {
    setPending(true);
    setError(null);
    const result = await inviteAction({ email, isAdmin });
    setPending(false);
    if (!result.ok) return setError(t(`errors.${result.error}`));
    notify("done", t("invited", { email: email.trim() }));
    setEmail("");
    setIsAdmin(false);
    router.refresh();
  };
  const setDisabled = async (id: string, disabled: boolean) => {
    const result = await setDisabledAction(id, disabled);
    if (result.ok) notify("done", t("done"));
    else notify("error", t(`errors.${result.error}`));
    setDisabling(null);
    router.refresh();
  };

  return (
    <Screen title={t("title")}>
      <p className="-mt-2 text-muted-foreground">{t("description")}</p>
      <Card className="p-4">
        <form
          noValidate
          className="flex flex-wrap items-start gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void invite();
          }}
        >
          <Field label={t("email")} error={error} className="min-w-56 flex-1">
            {(props) => (
              <Input
                {...props}
                type="email"
                className="h-11"
                autoComplete="off"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            )}
          </Field>
          <div className="w-full">
            <SwitchField
              label={t("inviteAdmin")}
              help={t("inviteAdminHelp")}
              checked={isAdmin}
              onChange={setIsAdmin}
            />
          </div>
          <Button type="submit" className="h-11 max-sm:w-full" disabled={pending}>
            {pending ? t("inviting") : t("invite")}
          </Button>
        </form>
      </Card>
      <h2 className="pt-3 text-lg font-semibold">{t("accounts")}</h2>
      <Card>
        <ul className="divide-y">
          {users.map((user) => (
            <li key={user.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {user.name}
                  {user.isAdmin && <Tag>{t("admin")}</Tag>}
                  {user.disabledAt && <Tag>{t("disabled")}</Tag>}
                </p>
                <p className="truncate text-xs text-muted-foreground">{user.email}</p>
              </div>
              {user.id !== me && (
                <Button
                  variant="outline"
                  className="h-11 bg-card px-5"
                  onClick={() =>
                    user.disabledAt ? void setDisabled(user.id, false) : setDisabling(user)
                  }
                >
                  {user.disabledAt ? t("enable") : t("disable")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Card>
      {invites.length > 0 && (
        <>
          <h2 className="pt-3 text-lg font-semibold">{t("invites")}</h2>
          <Card>
            <ul className="divide-y">
              {invites.map((i) => {
                const until = i.expiresAt.toISOString().slice(0, 10);
                return (
                  <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{i.email}</p>
                      <p className="text-xs text-muted-foreground">
                        {t(until < day ? "expired" : "expires", {
                          date: format.day(until, "withYear"),
                        })}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      className="h-11 px-4"
                      onClick={async () => {
                        await cancelInviteAction(i.id);
                        notify("done", t("cancelled"));
                        router.refresh();
                      }}
                    >
                      {t("cancel")}
                    </Button>
                  </li>
                );
              })}
            </ul>
          </Card>
        </>
      )}
      {disabling && (
        <Confirm
          open
          onClose={() => setDisabling(null)}
          title={t("disableTitle", { name: disabling.name })}
          text={t("disableText")}
          action={t("disable")}
          destructive
          onConfirm={() => setDisabled(disabling.id, true)}
        />
      )}
    </Screen>
  );
}
