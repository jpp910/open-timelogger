import { useSyncExternalStore } from "react";
import type { AppLocale } from "@/i18n/routing";

const KEY = "time-logger-demo-language";
const listeners = new Set<() => void>();

function first(): AppLocale {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "pt" || saved === "en") return saved;
  } catch {
    // Storage blocked: the browser's language.
  }
  return navigator.language.toLowerCase().startsWith("pt") ? "pt" : "en";
}

let language: AppLocale | undefined;
export const getLanguage = () => (language ??= first());

export function setLanguage(next: AppLocale) {
  language = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // It lasts until the page is closed.
  }
  for (const changed of listeners) changed();
}

export const useLanguage = () =>
  useSyncExternalStore((changed) => {
    listeners.add(changed);
    return () => listeners.delete(changed);
  }, getLanguage);
