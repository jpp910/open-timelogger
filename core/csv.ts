import { local } from "./dates";
import { centsOf, minutesOf, totals } from "./money";
import type { Entry, Period, Project } from "./types";
import { byTime } from "./views";

// The invoice file. ";" because Excel in Portuguese splits columns by it; decimals follow the
// language. Minutes go whole, so the sum matches the screen to the cent.

const HEADERS = {
  pt: [
    "Dia",
    "Início",
    "Fim",
    "Código",
    "Projeto",
    "Descrição",
    "Faturável",
    "Minutos",
    "Horas",
    "Preço por hora (EUR)",
    "Valor (EUR)",
  ],
  en: [
    "Day",
    "Start",
    "End",
    "Code",
    "Project",
    "Description",
    "Billable",
    "Minutes",
    "Hours",
    "Hourly price (EUR)",
    "Amount (EUR)",
  ],
} as const;
const WORDS = {
  pt: { yes: "Sim", no: "Não", total: "Total" },
  en: { yes: "Yes", no: "No", total: "Total" },
};

/** Text typed by someone: a cell that starts like a formula would run when opened in Excel. */
export function textCell(value: string) {
  const safe = /^[\s]*[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function periodCsv(
  project: Project,
  period: Period,
  entries: Entry[],
  language: "pt" | "en",
): { filename: string; text: string; cents: number; minutes: number } {
  const words = WORDS[language];
  const decimal = (n: number) => n.toFixed(2).replace(".", language === "pt" ? "," : ".");
  const list = entries.filter((e) => e.projectId === project.id).sort(byTime);
  const lines = list.map((e) => [
    e.day,
    local(e.startedAt, e.timeZone).time,
    local(e.endedAt, e.timeZone).time,
    textCell(project.code),
    textCell(project.name),
    textCell(e.description),
    e.billable ? words.yes : words.no,
    String(minutesOf(e)),
    decimal(minutesOf(e) / 60),
    decimal(e.rateCents / 100),
    decimal(centsOf(e) / 100),
  ]);
  const sum = totals(list);
  const total = [words.total, "", "", "", "", "", "", String(sum.minutes)];
  total.push(decimal(sum.minutes / 60), "", decimal(sum.cents / 100));
  const text = [HEADERS[language], ...lines, total].map((cells) => cells.join(";")).join("\r\n");
  const code = project.code.replace(/[^\p{L}\p{N}-]+/gu, "-");
  // The mark at the start tells Excel that the accents are UTF-8.
  return {
    filename: `${code}_${period.start}_${period.end}.csv`,
    text: `\uFEFF${text}\r\n`,
    minutes: sum.minutes,
    cents: sum.cents,
  };
}
