"use client";

import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AppLocale, AppPathname } from "@/i18n/routing";
import { PASSWORD_MIN_LENGTH, type NewPasswordInput } from "@/lib/schemas/auth";
import { cn } from "@/lib/utils";
import { AuthCard, AuthMessage, AuthTitle, FormError, SubmitButton } from "./auth-card";

type Result = { ok: true } | { ok: false; error: string };

/** What to show after saving. */
type Success = { title: string; description: string; cta: { href: AppPathname; label: string } };

// Choose a new password: recovery link and invitation (which also asks for the name).
export function PasswordForm({
  title,
  description,
  submitLabel,
  success,
  action,
  username,
  children,
}: {
  title: string;
  description?: string;
  submitLabel?: string;
  success: Success;
  action: (locale: AppLocale, input: NewPasswordInput) => Promise<Result>;
  /** Fields before the password (the name, in the invitation). */
  children?: React.ReactNode;
  /** Account email: tells the password manager which account the new password belongs to. */
  username?: string;
}) {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState(false);

  const lengthOk = password.length >= PASSWORD_MIN_LENGTH;
  const matchOk = password.length > 0 && password === confirm;

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!lengthOk || !matchOk) return;
    setError(null);
    startTransition(async () => {
      const result = await action(locale, { password, confirm });
      if (!result.ok) setError(result.error);
      else setDone(true);
    });
  };

  const rules = [
    { ok: lengthOk, label: t("newPassword.ruleLength") },
    { ok: matchOk, label: t("newPassword.ruleMatch") },
  ];

  if (done) return <AuthMessage {...success} />;

  return (
    <AuthCard>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        {/* Browsers ask for the account name next to a new password (console warning); hidden,
            only for the password manager. */}
        {username && (
          <input
            type="text"
            name="username"
            autoComplete="username"
            value={username}
            readOnly
            hidden
          />
        )}
        <div className="flex flex-col gap-1">
          <AuthTitle>{title}</AuthTitle>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>

        {children}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="np-1">{t("newPassword.password")}</Label>
          <Input
            id="np-1"
            type="password"
            autoComplete="new-password"
            autoFocus={!children}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-describedby="np-rules"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="np-2">{t("newPassword.confirm")}</Label>
          <Input
            id="np-2"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            aria-describedby="np-rules"
          />
        </div>

        <ul id="np-rules" className="flex flex-col gap-1.5 text-xs">
          {rules.map((rule) => (
            <li
              key={rule.label}
              className={cn(
                "flex items-center gap-2 transition-colors duration-(--duration-fast)",
                rule.ok ? "text-success" : "text-muted-foreground",
              )}
            >
              <span aria-hidden className="size-1.5 rounded-full bg-current" />
              {rule.label}
              <span className="sr-only">
                ({rule.ok ? t("newPassword.ruleMet") : t("newPassword.ruleNotMet")})
              </span>
            </li>
          ))}
        </ul>

        {error && <FormError>{t(`errors.${error}` as "errors.generic")}</FormError>}

        <SubmitButton
          pending={pending}
          pendingLabel={t("newPassword.submitting")}
          disabled={!lengthOk || !matchOk}
        >
          {submitLabel ?? t("newPassword.submit")}
        </SubmitButton>
      </form>
    </AuthCard>
  );
}
