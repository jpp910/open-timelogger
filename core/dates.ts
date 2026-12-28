// Days are "YYYY-MM-DD" and never depend on the computer's time zone.

const DAY_MS = 86_400_000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
const pad = (n: number) => String(n).padStart(2, "0");

export function isDay(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && toDay(at(value)) === value;
}
const toDay = (ms: number) => (Number.isNaN(ms) ? "" : new Date(ms).toISOString().slice(0, 10));

export const addDays = (day: string, n: number) => toDay(at(day) + n * DAY_MS);

/** Number of days from `a` to `b`. */
export const daysBetween = (a: string, b: string) => Math.round((at(b) - at(a)) / DAY_MS);

export function eachDay(from: string, to: string) {
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return days;
}

export const dayOfMonth = (day: string) => Number(day.slice(8));

/** 0 = Monday … 6 = Sunday. */
export const weekday = (day: string) => (new Date(at(day)).getUTCDay() + 6) % 7;
export const startOfWeek = (day: string) => addDays(day, -weekday(day));

const daysInMonth = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

/** The day `anchor` of the month that is `n` months after that of `day`, or the month's last day. */
export function monthDay(day: string, n: number, anchor: number) {
  const index = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 + n;
  const [year, month] = [Math.floor(index / 12), (index % 12) + 1];
  return `${year}-${pad(month)}-${pad(Math.min(anchor, daysInMonth(year, month)))}`;
}

export const startOfMonth = (day: string) => `${day.slice(0, 7)}-01`;
export const endOfMonth = (day: string) => addDays(monthDay(day, 1, 1), -1);

// ─── Time zones ──────────────────────────────────────────────────────────────

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

export function isTimeZone(timeZone: string) {
  // Only names: an offset ("+05:00") means the opposite to the database.
  if (!/^[A-Za-z]/.test(timeZone)) return false;
  try {
    formatter(timeZone);
    return true;
  } catch {
    return false;
  }
}

/** Day and clock time of an instant in a time zone. */
export function local(instant: string | number, timeZone: string) {
  const parts: Record<string, string> = {};
  for (const p of formatter(timeZone).formatToParts(new Date(instant))) parts[p.type] = p.value;
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
    second: Number(parts.second),
  };
}

/** Difference to UTC of an instant, in ms. */
function offset(ms: number, timeZone: string) {
  const l = local(ms, timeZone);
  const wall = Date.parse(`${l.day}T${l.time}:${pad(l.second)}Z`);
  return wall - Math.floor(ms / 1000) * 1000;
}

/**
 * The instant of a clock time. `null` when that time does not exist (the clock jumps forward). When
 * it happens twice (the clock goes back), the first one.
 */
export function instantOf(day: string, time: string, timeZone: string): string | null {
  const wall = Date.parse(`${day}T${time}:00Z`);
  const candidates = [
    wall - offset(wall - DAY_MS, timeZone),
    wall - offset(wall + DAY_MS, timeZone),
  ];
  const valid = candidates.filter((ms) => {
    const l = local(ms, timeZone);
    return l.day === day && l.time === time;
  });
  return valid.length ? new Date(Math.min(...valid)).toISOString() : null;
}

/** First instant of a day: midnight, or later in the zones where the clock jumps at midnight. */
export function startOfDay(day: string, timeZone: string): string {
  const midnight = instantOf(day, "00:00", timeZone);
  if (midnight) return midnight;
  let [low, high] = [at(day) - DAY_MS, at(day) + DAY_MS];
  while (high - low > 1000) {
    const middle = Math.floor((low + high) / 2000) * 1000;
    if (local(middle, timeZone).day < day) low = middle;
    else high = middle;
  }
  return new Date(high).toISOString();
}

export const today = (now: string | number, timeZone: string) => local(now, timeZone).day;
