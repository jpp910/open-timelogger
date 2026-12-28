import { createTranslator } from "next-intl";
import { MESSAGES } from "@/i18n/messages";
import type { AppLocale } from "@/i18n/routing";
import { intlLocale } from "@/lib/format/locale";
import type { OutgoingEmail } from "./send";

// Colours of app/globals.css written out: email programs do not read CSS variables.

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const translator = (locale: AppLocale) =>
  createTranslator({ locale, messages: MESSAGES[locale], namespace: "Emails" });

function compose(
  locale: AppLocale,
  content: {
    title: string;
    text: string;
    code?: string;
    button?: { label: string; url: string };
    note: string;
  },
) {
  const { title, text, code, button, note } = content;
  const p = (s: string, style = "") => `<p style="margin:0 0 16px;${style}">${escape(s)}</p>`;
  const html = `<!doctype html><html lang="${intlLocale[locale]}"><body style="margin:0;padding:32px 16px;background:#F6F6F4;color:#14181F;font:15px/22px Arial,sans-serif"><div style="max-width:440px;margin:auto;padding:28px;background:#fff;border:1px solid #DCDCD6;border-radius:18px"><h1 style="margin:0 0 12px;font-size:20px;line-height:28px">${escape(title)}</h1>${p(text)}${
    code ? p(code, "font:600 30px/40px monospace;letter-spacing:.2em") : ""
  }${
    button
      ? `<p style="margin:0 0 16px"><a href="${escape(button.url)}" style="display:inline-block;padding:12px 22px;border-radius:99px;background:#182C54;color:#fff;font-weight:600;text-decoration:none">${escape(button.label)}</a></p>${p(button.url, "font-size:12px;color:#5C626E;word-break:break-all")}`
      : ""
  }${p(note, "margin:0;font-size:13px;color:#5C626E")}</div></body></html>`;
  return { html, text: [title, text, code ?? button?.url, note].filter(Boolean).join("\n\n") };
}

export function codeEmail(to: string, locale: AppLocale, code: string): OutgoingEmail {
  const t = translator(locale);
  const content = { title: t("code.title"), text: t("code.text"), code, note: t("code.note") };
  return { kind: "code", to, subject: t("code.subject", { code }), ...compose(locale, content) };
}

export function resetEmail(to: string, locale: AppLocale, url: string): OutgoingEmail {
  const t = translator(locale);
  return {
    kind: "reset",
    to,
    subject: t("reset.subject"),
    ...compose(locale, {
      title: t("reset.title"),
      text: t("reset.text"),
      button: { label: t("reset.button"), url },
      note: t("reset.note"),
    }),
  };
}

export function inviteEmail(
  to: string,
  locale: AppLocale,
  url: string,
  days: number,
): OutgoingEmail {
  const t = translator(locale);
  return {
    kind: "invite",
    to,
    subject: t("invite.subject"),
    ...compose(locale, {
      title: t("invite.title"),
      text: t("invite.text"),
      button: { label: t("invite.button"), url },
      note: t("invite.note", { days }),
    }),
  };
}
