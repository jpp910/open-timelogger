"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { acceptInviteAction, checkInviteAction } from "@/server/actions/auth";
import { AuthCard, AuthMessage } from "./auth-card";
import { PasswordForm } from "./password-form";

/** Creates the account from the invitation link. The secret comes after "#", which only the
    browser sees. */
export function InviteForm() {
  const t = useTranslations("Auth.invite");
  const signIn = useTranslations("Auth.signIn");
  const [invite, setInvite] = useState<{ token: string; email: string } | null>();
  const [name, setName] = useState("");

  useEffect(() => {
    const token = window.location.hash.slice(1);
    checkInviteAction(token)
      .then((email) => setInvite(email ? { token, email } : null))
      .catch(() => setInvite(null));
  }, []);

  if (invite === undefined) return <AuthCard aria-busy className="h-72" />;
  if (invite === null) {
    return <AuthMessage title={t("invalidTitle")} description={t("invalidDescription")} />;
  }
  return (
    <PasswordForm
      title={t("title")}
      description={t("description", { email: invite.email })}
      submitLabel={t("submit")}
      username={invite.email}
      action={(locale, input) =>
        acceptInviteAction(locale, {
          ...input,
          name,
          token: invite.token,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        })
      }
      success={{
        title: t("doneTitle"),
        description: t("doneDescription"),
        cta: { href: "/sign-in", label: signIn("submit") },
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="invite-name">{t("name")}</Label>
        <Input
          id="invite-name"
          autoComplete="name"
          autoFocus
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
    </PasswordForm>
  );
}
