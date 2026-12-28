"use client";

import { useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link } from "@/i18n/navigation";
import { signInSchema, type SignInInput } from "@/lib/schemas/auth";
import { signInAction } from "@/server/actions/auth";
import { AuthCard, AuthTitle, FormError, SubmitButton } from "./auth-card";

// Sign-in screen.
export function SignInForm() {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<SignInInput>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    setServerError(null);
    startTransition(async () => {
      const result = await signInAction(locale, values);
      if (!result.ok) setServerError(result.error);
    });
  });

  return (
    <AuthCard>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        <AuthTitle>{t("signIn.title")}</AuthTitle>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="login-email">{t("signIn.email")}</Label>
          <Input
            id="login-email"
            type="email"
            autoComplete="username"
            placeholder={t("signIn.emailPlaceholder")}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "login-email-error" : undefined}
            {...form.register("email")}
          />
          {errors.email?.message && (
            <span id="login-email-error" className="text-xs text-destructive">
              {t(`errors.${errors.email.message}` as "errors.emailInvalid")}
            </span>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="login-password">{t("signIn.password")}</Label>
          <div className="relative">
            <Input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              className="pr-11"
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? "login-password-error" : undefined}
              {...form.register("password")}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? t("signIn.hidePassword") : t("signIn.showPassword")}
              aria-pressed={showPassword}
              className="absolute top-0 right-0 inline-flex size-10 items-center justify-center rounded-full text-muted-foreground transition-colors duration-(--duration-fast) hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
            >
              {showPassword ? (
                <EyeOff aria-hidden className="size-[18px]" strokeWidth={1.5} />
              ) : (
                <Eye aria-hidden className="size-[18px]" strokeWidth={1.5} />
              )}
            </button>
          </div>
          {errors.password?.message && (
            <span id="login-password-error" className="text-xs text-destructive">
              {t(`errors.${errors.password.message}` as "errors.passwordRequired")}
            </span>
          )}
        </div>

        {serverError && <FormError>{t(`errors.${serverError}` as "errors.generic")}</FormError>}

        <SubmitButton pending={pending} pendingLabel={t("signIn.submitting")}>
          {t("signIn.submit")}
        </SubmitButton>

        <Link
          href="/recover"
          className="inline-flex min-h-10 items-center self-center text-[13px] leading-[18px] text-primary underline underline-offset-2"
        >
          {t("signIn.forgot")}
        </Link>
      </form>
    </AuthCard>
  );
}
