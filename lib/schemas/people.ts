import * as z from "zod";
import { isTimeZone } from "@/core/dates";
import { newPasswordSchema } from "./auth";

export const inviteSchema = z.object({
  email: z
    .string()
    .trim()
    .max(254)
    .pipe(z.email({ error: "emailInvalid" })),
  isAdmin: z.boolean(),
});

export const acceptInviteSchema = newPasswordSchema.and(
  z.object({
    token: z.string().min(20).max(100),
    name: z.string().trim().min(1, { error: "nameRequired" }).max(120),
    timeZone: z.string().max(64).refine(isTimeZone),
  }),
);
