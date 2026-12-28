import * as z from "zod";
import { isDay, isTimeZone } from "./dates";
import { PROJECT_COLORS } from "./types";

// Everything that can be changed in the app. Each command is validated here before the rules
// (engine.ts) see it, on the server and in the demo alike.

const id = z.string().min(1).max(64);
const day = z.string().refine((v) => isDay(v) && v >= "2000-01-01" && v < "2100-01-01");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const text = (max: number) => z.string().trim().max(max);
/** Up to 100 000,00 € an hour. */
const rateCents = z.int().min(0).max(10_000_000);
const plannedMinutes = z.int().min(1).max(60_000_000).nullable();

const periodFields = { start: day, end: day, rateCents, plannedMinutes };

/**
 * What the person saw before confirming (`effect`, as text). If the answer is another by then,
 * because of another tab or device, nothing is saved.
 */
const seen = z.string().max(200_000).optional();

/**
 * The row as it was on the screen that sends the command. Whatever is there by now is compared with
 * it (engine.ts), so that a screen left open never saves over something newer.
 */
const was = z
  .record(z.string().max(40), z.union([z.string().max(20_000), z.number(), z.boolean(), z.null()]))
  .optional();

/**
 * Made by the form that creates the row. The same form sent twice, because the first answer was
 * lost, never creates two.
 */
const createdId = z.uuid().optional();

const projectFields = {
  code: text(40).min(1),
  name: text(120).min(1),
  color: z.enum(PROJECT_COLORS),
  billable: z.boolean(),
  notes: text(20_000),
  autoPeriods: z.boolean(),
};

const entryFields = {
  projectId: id,
  day,
  start: time,
  /** "00:00" is the midnight that ends the day. */
  end: time,
  description: text(500),
  billable: z.boolean(),
};

/** The price per hour on screen, when it counts. */
const seenRate = rateCents.optional();

const timerFields = { projectId: id, description: text(500), billable: z.boolean() };

export const commandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("project.create"),
    id: createdId,
    ...projectFields,
    period: z.object(periodFields),
  }),
  z.object({ type: z.literal("project.update"), id, ...projectFields, was }),
  z.object({ type: z.literal("project.archive"), id, archived: z.boolean() }),
  z.object({ type: z.literal("project.delete"), id, was }),
  z.object({ type: z.literal("period.create"), projectId: id, ...periodFields, seen }),
  z.object({
    type: z.literal("period.update"),
    id,
    ...periodFields,
    /** The person agreed to shorten the periods this one now runs into. */
    adjustNeighbours: z.boolean(),
    /** Every entry of the period takes its price, even if the price stays the same. */
    applyPrice: z.boolean().optional(),
    was,
    seen,
  }),
  z.object({ type: z.literal("period.delete"), id, was }),
  z.object({
    type: z.literal("period.invoice"),
    id,
    was,
    /** The total on screen, which is what goes in the invoice. */
    seen: z.object({ minutes: z.int(), cents: z.int() }).optional(),
  }),
  z.object({ type: z.literal("period.reopen"), id, was }),
  z.object({ type: z.literal("periods.ensure") }),
  z.object({ type: z.literal("timer.start"), ...timerFields }),
  /** Only what changed; `was` has those fields and `startedAt`, which says which timer. */
  z.object({ type: z.literal("timer.update"), ...z.object(timerFields).partial().shape, was }),
  /** `startedAt` says which timer: a late click never stops another one. */
  z.object({
    type: z.literal("timer.stop"),
    startedAt: z.iso.datetime(),
    /** When Stop was pressed, by the server's clock: the entry ends then, not when this arrives. */
    pressedAt: z.iso.datetime().optional(),
    /** What the screen showed: the entry gets exactly this, or the timer keeps running. */
    ...z.object(timerFields).partial().shape,
    was,
  }),
  z.object({ type: z.literal("timer.discard"), startedAt: z.iso.datetime() }),
  z.object({ type: z.literal("entry.create"), id: createdId, ...entryFields, seenRate }),
  z.object({ type: z.literal("entry.update"), id, ...entryFields, was, seenRate }),
  z.object({ type: z.literal("entry.delete"), id, was }),
  z.object({
    type: z.literal("settings.timeZone"),
    timeZone: z.string().max(64).refine(isTimeZone),
  }),
]);

export type Command = z.infer<typeof commandSchema>;
export type CommandOf<T extends Command["type"]> = Extract<Command, { type: T }>;

const guarded = new Set<string>(
  commandSchema.options.filter((o) => "was" in o.shape).map((o) => o.shape.type.value),
);
/**
 * What the server accepts from outside: a command that has `was` cannot leave it out. Archiving has
 * none: it changes only that, whatever the rest of the row is by now.
 */
export const requestSchema = commandSchema.refine(
  (command) =>
    !guarded.has(command.type) ||
    ("was" in command && command.was !== undefined && Object.keys(command.was).length > 0),
);

type Needs<C, K extends keyof C> = C & { [P in K]-?: NonNullable<C[P]> };
type Guarded = {
  [T in Command["type"]]: CommandOf<T> extends { was?: unknown }
    ? Needs<CommandOf<T>, "was" & keyof CommandOf<T>>
    : CommandOf<T>;
};
type Created = "project.create" | "entry.create";
/** What the screens may send: how the row was, or the id of the one they create. */
export type ScreenCommand = {
  [T in Command["type"]]: T extends Created ? Guarded[T] & { id: string } : Guarded[T];
}[Command["type"]];
