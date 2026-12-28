import type { AppLocale } from "@/i18n/routing";
import { intlLocale } from "./locale";

// How hours, money and days are written. Everything arrives calculated from core/.

/** 90 → "1h 30m" */
export const duration = (minutes: number) =>
  `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;

/** 90 → "1h30", for tight places. */
export const shortDuration = (minutes: number) => {
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)}h${rest ? String(rest).padStart(2, "0") : ""}`;
};

/** 1234 → "12,34 h" in Portuguese: hours with two decimals, as they are multiplied by the price. */
export const decimalHours = (hundredths: number, locale: AppLocale) =>
  `${(hundredths / 100).toFixed(2).replace(".", locale === "pt" ? "," : ".")} h`;

/** Seconds on the stopwatch: "01:02:03". */
export const clock = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");

const cache = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();
function cached<T extends Intl.NumberFormat | Intl.DateTimeFormat>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key) as T;
}

export const euros = (cents: number, locale: AppLocale) =>
  cached(
    `euro-${locale}`,
    () =>
      // useGrouping "always": in pt-PT the default leaves 5688 without the space.
      new Intl.NumberFormat(intlLocale[locale], {
        style: "currency",
        currency: "EUR",
        useGrouping: "always",
      }),
  ).format(cents / 100);

const STYLES = {
  /** 22 dez · Dec 22 */
  short: { day: "numeric", month: "short" },
  /** 22 dez 2026 */
  withYear: { day: "numeric", month: "short", year: "numeric" },
  /** terça-feira, 22 de dezembro */
  long: { weekday: "long", day: "numeric", month: "long" },
  /** dezembro de 2026 */
  month: { month: "long", year: "numeric" },
  /** ter */
  weekday: { weekday: "short" },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

/** Writes a day ("2026-12-22"). */
export function dayText(day: string, style: keyof typeof STYLES, locale: AppLocale): string {
  // In pt-PT, Intl writes "22/12" for a day with a short month: the pieces are joined here.
  if (locale === "pt" && (style === "short" || style === "withYear")) {
    const month = write(day, "short-month", { month: "short" }, locale);
    const text = `${Number(day.slice(8))} ${month}`;
    return style === "short" ? text : `${text} ${day.slice(0, 4)}`;
  }
  const text = write(day, style, STYLES[style], locale);
  return style === "long" || style === "month" ? text[0]!.toUpperCase() + text.slice(1) : text;
}

function write(day: string, key: string, style: Intl.DateTimeFormatOptions, locale: AppLocale) {
  return cached(
    `${key}-${locale}`,
    () => new Intl.DateTimeFormat(intlLocale[locale], { ...style, timeZone: "UTC" }),
  )
    .format(new Date(`${day}T12:00:00Z`))
    .replaceAll(".", "");
}

/** "45", "45,5", "1 234.50" → 45, 45.5, 1234.5; `null` if it is not a number. "1.234" is not:
 *  it could be a thousand or one and a bit. */
export function parseNumber(text: string): number | null {
  const clean = text.replace(/[\s€]/g, "").replace(",", ".");
  return /^\d+(\.\d{1,2})?$/.test(clean) ? Number(clean) : null;
}

/** 4550 → "45,50" in Portuguese, to edit. */
export const editable = (value: number, locale: AppLocale) =>
  String(value).replace(".", locale === "pt" ? "," : ".");
