import "server-only";
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

// With RESEND_API_KEY, emails go out through Resend. Without it (development, tests) nothing goes
// out: they stay in .outbox/emails.jsonl, where the end-to-end tests read the codes.

export type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** To find the email in the tests. */
  kind: "code" | "reset" | "invite";
};

export async function sendEmail(email: OutgoingEmail): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    // The codes of real people never end up in a file. The browser tests, which run the production
    // build, say where they want theirs.
    const testing = process.env.EMAIL_OUTBOX_FILE && !process.env.RAILWAY_ENVIRONMENT_NAME;
    if (process.env.NODE_ENV === "production" && !testing) {
      throw new Error("RESEND_API_KEY is missing.");
    }
    const file =
      process.env.EMAIL_OUTBOX_FILE ?? path.join(process.cwd(), ".outbox", "emails.jsonl");
    await mkdir(path.dirname(file), { recursive: true });
    await appendFile(file, `${JSON.stringify({ ...email, sentAt: new Date() })}\n`);
    return;
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: email.to,
      subject: email.subject,
      text: email.text,
      html: email.html,
    }),
  });
  if (!response.ok) throw new Error(`Resend refused the email (${response.status}).`);
}
