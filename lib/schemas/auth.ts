import * as z from "zod";

// Schemas of the sign-in forms, used in the browser (React Hook Form) and on the server. The
// messages are translation keys (Auth.errors.*).

export const signInSchema = z.object({
  email: z
    .string()
    .trim()
    .pipe(z.email({ error: "emailInvalid" })),
  password: z.string().min(1, { error: "passwordRequired" }),
});

export type SignInInput = z.infer<typeof signInSchema>;

export const verifyCodeSchema = z.object({
  code: z.string().regex(/^\d{6}$/, { error: "codeFormat" }),
  trustDevice: z.boolean(),
});

export type VerifyCodeInput = z.infer<typeof verifyCodeSchema>;

/** Minimum number of characters. */
export const PASSWORD_MIN_LENGTH = 12;

export const newPasswordSchema = z
  .object({
    password: z.string().min(PASSWORD_MIN_LENGTH, { error: "passwordTooShort" }),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { error: "passwordsDontMatch", path: ["confirm"] });

export type NewPasswordInput = z.infer<typeof newPasswordSchema>;

/** Change password (avatar menu): the current one and the new one, with the first-access rules. */
export const changePasswordSchema = z
  .object({
    current: z.string().min(1, { error: "currentRequired" }),
    password: z.string().min(PASSWORD_MIN_LENGTH, { error: "passwordTooShort" }),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { error: "passwordsDontMatch", path: ["confirm"] });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const requestResetSchema = z.object({
  email: z
    .string()
    .trim()
    .pipe(z.email({ error: "emailInvalid" })),
});

export type RequestResetInput = z.infer<typeof requestResetSchema>;
