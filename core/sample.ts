import { addDays, dayOfMonth, instantOf, today, weekday } from "./dates";
import { missingPeriods, monthFrom, rateOn } from "./periods";
import type { Entry, Period, Project, State } from "./types";

// Made-up projects and hours, always until yesterday: for the demo and for development.

type Language = "pt" | "en";

const TEXTS = {
  pt: {
    bridge: "Ponte pedonal do Freixo",
    bridgeNotes: "Projeto de execução. Fatura mensal, fechada ao dia 20.",
    house: "Moradia Vale Verde",
    internal: "Interno",
    foundations: "Cálculo das fundações",
    drawings: "Desenhos de execução",
    columns: "Verificação dos pilares",
    call: "Chamada com o cliente",
    report: "Relatório de cálculo",
    quantities: "Medições e orçamento",
    archive: "Organizar o arquivo",
    meeting: "Reunião de projeto",
    model: "Modelo da estrutura",
    review: "Revisão das peças",
    site: "Visita à obra",
    training: "Formação",
  },
  en: {
    bridge: "Riverside footbridge",
    bridgeNotes: "Detailed design. Invoiced monthly, closed on the 20th.",
    house: "Green Valley house",
    internal: "Internal",
    foundations: "Foundation design",
    drawings: "Construction drawings",
    columns: "Column checks",
    call: "Call with the client",
    report: "Design report",
    quantities: "Quantities and budget",
    archive: "Tidy up the archive",
    meeting: "Project meeting",
    model: "Structural model",
    review: "Review of the drawings",
    site: "Site visit",
    training: "Training",
  },
};
type Text = keyof (typeof TEXTS)["pt"];

/** Project (0, 1 or 2: the last one is not billable), what was done, start and end. */
type Work = [project: number, text: Text, start: string, end: string];

const DAYS: Work[][] = [
  [
    [0, "foundations", "09:00", "12:30"],
    [1, "drawings", "14:00", "16:15"],
  ],
  [
    [0, "columns", "09:15", "11:45"],
    [1, "call", "12:00", "12:25"],
    [0, "report", "14:00", "17:10"],
  ],
  [
    [1, "quantities", "08:45", "12:30"],
    [2, "archive", "14:00", "14:40"],
  ],
  [
    [0, "meeting", "10:00", "11:20"],
    [0, "model", "11:30", "13:00"],
    [1, "review", "15:00", "18:05"],
  ],
  [
    [1, "site", "09:00", "11:30"],
    [2, "training", "14:30", "16:00"],
  ],
];

export function sampleState(now: string, timeZone: string, language: Language = "pt"): State {
  const text = TEXTS[language];
  const day = today(now, timeZone);
  let n = 0;
  const newId = () => `sample-${++n}`;
  const project = (
    fields: Pick<Project, "code" | "name" | "color" | "billable" | "notes">,
  ): Project => ({ id: newId(), ...fields, archived: false, autoPeriods: true });
  const projects = [
    project({
      code: "2026-014",
      name: text.bridge,
      color: "navy",
      billable: true,
      notes: text.bridgeNotes,
    }),
    project({
      code: "2026-021",
      name: text.house,
      color: "green",
      billable: true,
      notes: "",
    }),
    project({ code: "INT", name: text.internal, color: "amber", billable: false, notes: "" }),
  ];

  const first = addDays(day, -75);
  const periods: Period[] = projects.flatMap((p, i) => {
    // The first one runs from the 21st to the 20th; the others follow the calendar.
    const start = `${first.slice(0, 8)}${i === 0 ? "21" : "01"}`;
    const from = start <= first ? start : addDays(start, -31).slice(0, 8) + "21";
    const one: Period = {
      id: newId(),
      projectId: p.id,
      start: from,
      end: monthFrom(from),
      rateCents: [4500, 4000, 0][i]!,
      plannedMinutes: i === 0 ? 60 * 60 : null,
      invoiced: false,
      anchorDay: dayOfMonth(from),
    };
    const next = missingPeriods(one, day, newId).map((x) =>
      // A price rise in the latest period of the first project.
      i === 0 && x.end >= day ? { ...x, rateCents: 4800 } : x,
    );
    return [{ ...one, invoiced: i === 0 && one.end < day }, ...next];
  });

  const entries: Entry[] = [];
  let turn = 0;
  for (let d = first; d < day; d = addDays(d, 1)) {
    if (weekday(d) > 4) continue;
    for (const [index, what, start, end] of DAYS[turn++ % DAYS.length]!) {
      const { id: projectId, billable } = projects[index]!;
      entries.push({
        id: newId(),
        projectId,
        description: text[what],
        billable,
        startedAt: instantOf(d, start, timeZone)!,
        endedAt: instantOf(d, end, timeZone)!,
        day: d,
        timeZone,
        rateCents: rateOn(periods, projectId, d),
      });
    }
  }
  return { timeZone, projects, periods, entries, timer: null };
}
