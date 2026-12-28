"use client";

import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link } from "@/i18n/navigation";
import { resendCodeAction, verifyCodeAction } from "@/server/actions/auth";
import { AuthCard, AuthTitle, FormError, SubmitButton } from "./auth-card";

// Verification code screen.
export function CodeForm({ emailHint }: { emailHint: string }) {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const [code, setCode] = useState("");
  // On by default.
  const [trustDevice, setTrustDevice] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [verifying, startVerify] = useTransition();
  const [resending, startResend] = useTransition();
  const [resent, setResent] = useState(false);
  const complete = /^\d{6}$/.test(code);

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!complete) return;
    setError(null);
    startVerify(async () => {
      const result = await verifyCodeAction(locale, { code, trustDevice });
      if (!result.ok) setError(result.error);
    });
  };

  const onResend = () => {
    setError(null);
    startResend(async () => {
      const result = await resendCodeAction();
      if (result.ok) {
        setResent(true);
        setCode("");
      } else {
        setError(result.error);
      }
    });
  };

  return (
    <AuthCard>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <AuthTitle>{t("code.title")}</AuthTitle>
          <p className="text-sm text-muted-foreground">
            {t("code.description", { email: emailHint })}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="otp">{t("code.label")}</Label>
          <Input
            id="otp"
            name="otp"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="000000"
            autoFocus
            value={code}
            // No maxLength: pasting "123 456" or "123-456" must give 123456 (the browser's limit
            // would cut it before we strip the non-digits).
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            aria-invalid={error === "invalidCode"}
            className="h-12 text-center font-mono text-lg font-medium tracking-[0.4em] tabular-nums"
          />
        </div>

        <div className="flex items-center gap-2">
          <Checkbox
            id="trust-device"
            checked={trustDevice}
            onCheckedChange={(value) => setTrustDevice(value === true)}
          />
          <Label htmlFor="trust-device" className="font-normal">
            {t("code.trust")}
          </Label>
        </div>

        {error && <FormError>{t(`errors.${error}` as "errors.generic")}</FormError>}

        <SubmitButton pending={verifying} pendingLabel={t("code.submitting")} disabled={!complete}>
          {t("code.submit")}
        </SubmitButton>

        <div className="flex items-center justify-between text-xs">
          <Link
            href="/sign-in"
            className="inline-flex min-h-10 items-center text-primary underline-offset-4 hover:underline"
          >
            {t("code.back")}
          </Link>
          <button
            type="button"
            onClick={onResend}
            disabled={resending}
            aria-live="polite"
            className="inline-flex min-h-10 items-center text-primary underline-offset-4 hover:underline disabled:opacity-60"
          >
            {resending ? t("code.resending") : resent ? t("code.resent") : t("code.resend")}
          </button>
        </div>
      </form>
    </AuthCard>
  );
}
