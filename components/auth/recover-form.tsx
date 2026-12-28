"use client";

import { useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link } from "@/i18n/navigation";
import { requestResetSchema, type RequestResetInput } from "@/lib/schemas/auth";
import { requestPasswordResetAction } from "@/server/actions/auth";
import { AuthCard, AuthTitle, FormError, SubmitButton } from "./auth-card";

// Recover password: request the link and "check your email".
export function RecoverForm() {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const [sent, setSent] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<RequestResetInput>({
    resolver: zodResolver(requestResetSchema),
    defaultValues: { email: "" },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    setServerError(null);
    startTransition(async () => {
      const result = await requestPasswordResetAction(locale, values);
      if (result.ok) setSent(true);
      else setServerError(result.error);
    });
  });

  const backLink = (
    <Link
      href="/sign-in"
      className="inline-flex min-h-10 items-center self-center text-[13px] leading-[18px] text-primary underline underline-offset-2"
    >
      {t("recover.back")}
    </Link>
  );

  if (sent) {
    return (
      <AuthCard>
        <div className="flex flex-col gap-1" role="status">
          <AuthTitle>{t("recover.sentTitle")}</AuthTitle>
          <p className="text-sm text-muted-foreground">{t("recover.sentDescription")}</p>
        </div>
        <div className="flex items-center justify-between text-xs">
          <Link
            href="/sign-in"
            className="inline-flex min-h-10 items-center text-primary underline-offset-4 hover:underline"
          >
            {t("recover.back")}
          </Link>
          <button
            type="button"
            onClick={() => setSent(false)}
            className="inline-flex min-h-10 items-center text-primary underline-offset-4 hover:underline"
          >
            {t("recover.again")}
          </button>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <AuthTitle>{t("recover.title")}</AuthTitle>
          <p className="text-sm text-muted-foreground">{t("recover.description")}</p>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="rec-email">{t("recover.email")}</Label>
          <Input
            id="rec-email"
            type="email"
            autoComplete="username"
            autoFocus
            placeholder={t("recover.emailPlaceholder")}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "rec-email-error" : undefined}
            {...form.register("email")}
          />
          {errors.email?.message && (
            <span id="rec-email-error" className="text-xs text-destructive">
              {t(`errors.${errors.email.message}` as "errors.emailInvalid")}
            </span>
          )}
        </div>

        {serverError && <FormError>{t(`errors.${serverError}` as "errors.generic")}</FormError>}

        <SubmitButton pending={pending} pendingLabel={t("recover.submitting")}>
          {t("recover.submit")}
        </SubmitButton>

        {backLink}
      </form>
    </AuthCard>
  );
}
