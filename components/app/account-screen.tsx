"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { LocaleSwitcher } from "@/components/common/locale-switcher";
import { notify } from "@/components/common/toaster";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PASSWORD_MIN_LENGTH } from "@/lib/schemas/auth";
import { saveFile } from "@/lib/save-file";
import {
  deleteAccountAction,
  exportAccountAction,
  saveLocaleAction,
} from "@/server/actions/account";
import { changePasswordAction } from "@/server/actions/auth";
import { Card, Field, FormDialog, Screen } from "./parts";
import { useApp } from "./provider";

type Open = "password" | "export" | "delete" | null;

export function AccountScreen({ person }: { person: { name: string; email: string } }) {
  const t = useTranslations("Account");
  const app = useApp();
  const [open, setOpen] = useState<Open>(null);
  const zones = Intl.supportedValuesOf("timeZone");
  const { timeZone } = app.base;
  return (
    <Screen title={t("title")}>
      <p className="-mt-2 text-muted-foreground">
        {person.name} · {person.email}
      </p>
      <Card className="divide-y">
        <Row label={t("language")}>
          <LocaleSwitcher save={saveLocaleAction} />
        </Row>
        <div className="p-4">
          <Field label={t("timeZone")} help={t("timeZoneHelp")}>
            {(props) => (
              // The browser's own list: on the phone, 400 zones are easier to search there.
              <select
                {...props}
                className="h-11 w-full rounded-md border border-input bg-card px-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/30 md:max-w-sm"
                value={timeZone}
                onChange={(e) =>
                  void app.act(
                    { type: "settings.timeZone", timeZone: e.target.value },
                    t("timeZoneSaved"),
                  )
                }
              >
                {[...new Set([timeZone, ...zones])].sort().map((zone) => (
                  <option key={zone}>{zone}</option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <Row label={t("password")}>
          <Button
            variant="outline"
            className="h-11 bg-card px-5"
            onClick={() => setOpen("password")}
          >
            {t("changePassword")}
          </Button>
        </Row>
      </Card>
      <h2 className="pt-3 text-lg font-semibold">{t("data")}</h2>
      <Card className="divide-y">
        <Row label={t("export")} help={t("exportHelp")}>
          <Button variant="outline" className="h-11 bg-card px-5" onClick={() => setOpen("export")}>
            {t("export")}
          </Button>
        </Row>
        <Row label={t("delete")} help={t("deleteHelp")}>
          <Button variant="destructive" className="h-11 px-5" onClick={() => setOpen("delete")}>
            {t("delete")}
          </Button>
        </Row>
      </Card>
      {open === "password" && <ChangePassword email={person.email} onClose={() => setOpen(null)} />}
      {open === "export" && <WithPassword kind="export" onClose={() => setOpen(null)} />}
      {open === "delete" && <WithPassword kind="delete" onClose={() => setOpen(null)} />}
    </Screen>
  );
}

function Row({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div>
        <p className="font-medium">{label}</p>
        {help && <p className="text-xs text-muted-foreground">{help}</p>}
      </div>
      {children}
    </div>
  );
}

function useAuthError() {
  const t = useTranslations("Auth.errors");
  const account = useTranslations("Account");
  return (error: string) => (error === "lastAdmin" ? account("lastAdmin") : t(error as "generic"));
}

function ChangePassword({ email, onClose }: { email: string; onClose: () => void }) {
  const t = useTranslations("Account");
  const auth = useTranslations("Auth");
  const errorText = useAuthError();
  const [values, setValues] = useState({ current: "", password: "", confirm: "" });
  const [error, setError] = useState<string | null>(null);
  const field = (name: keyof typeof values, label: string, autoComplete: string) => (
    <Field label={label} help={name === "password" ? auth("newPassword.ruleLength") : undefined}>
      {(props) => (
        <Input
          {...props}
          type="password"
          className="h-11"
          autoComplete={autoComplete}
          value={values[name]}
          onChange={(e) => setValues({ ...values, [name]: e.target.value })}
        />
      )}
    </Field>
  );
  return (
    <FormDialog
      open
      title={t("changePassword")}
      onClose={onClose}
      error={error}
      onSubmit={async () => {
        const problem = !values.current
          ? "currentRequired"
          : values.password.length < PASSWORD_MIN_LENGTH
            ? "passwordTooShort"
            : values.password !== values.confirm
              ? "passwordsDontMatch"
              : null;
        if (problem) return setError(errorText(problem));
        const result = await changePasswordAction(values);
        if (!result.ok) return setError(errorText(result.error));
        notify("done", t("passwordChanged"));
        onClose();
      }}
    >
      <input type="text" autoComplete="username" value={email} readOnly hidden />
      {field("current", t("currentPassword"), "current-password")}
      {field("password", auth("newPassword.password"), "new-password")}
      {field("confirm", auth("newPassword.confirm"), "new-password")}
    </FormDialog>
  );
}

/** Taking everything out and deleting everything ask for the password again. */
function WithPassword({ kind, onClose }: { kind: "export" | "delete"; onClose: () => void }) {
  const t = useTranslations("Account");
  const locale = useLocale();
  const app = useApp();
  const errorText = useAuthError();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <FormDialog
      open
      title={kind === "export" ? t("export") : t("deleteTitle")}
      description={kind === "export" ? t("exportHelp") : t("deleteText")}
      submitLabel={kind === "export" ? t("export") : t("deleteConfirm")}
      destructive={kind === "delete"}
      onClose={onClose}
      error={error}
      onSubmit={async () => {
        if (kind === "delete") {
          const result = await deleteAccountAction(locale, password);
          return setError(errorText(result.error));
        }
        const result = await exportAccountAction(password);
        if (!result.ok) return setError(errorText(result.error));
        saveFile(`time-logger_${app.day}.json`, result.text, "application/json");
        notify("done", t("exported"));
        onClose();
      }}
    >
      <Field label={t("confirmPassword")}>
        {(props) => (
          <Input
            {...props}
            type="password"
            className="h-11"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
      </Field>
    </FormDialog>
  );
}
