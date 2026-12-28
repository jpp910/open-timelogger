// Notices of the nightly job. Does not go through the database, which may be exactly what failed;
// and if the notice cannot go out, it fails instead of staying silent. The text never carries the
// original error (it may contain the database address): that stays in the logs.
export async function sendAlert(
  subject: string,
  text: string,
  env: NodeJS.ProcessEnv = process.env,
) {
  const { RESEND_API_KEY, EMAIL_FROM, BACKUP_ALERT_TO } = env;
  if (!RESEND_API_KEY || !EMAIL_FROM || !BACKUP_ALERT_TO) {
    throw new Error("Notice not sent: RESEND_API_KEY, EMAIL_FROM or BACKUP_ALERT_TO is missing.");
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: EMAIL_FROM,
      to: BACKUP_ALERT_TO,
      subject: `time logger, backups: ${subject}`,
      text,
    }),
  });
  if (!response.ok) throw new Error(`Resend refused the notice (${response.status}).`);
}
