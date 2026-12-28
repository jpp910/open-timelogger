/**
 * Email masked for display without revealing it all: "ana.ribeiro@example.com" →
 * "a•••@example.com".
 */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at <= 0) return "•••";
  return `${email[0]}•••${email.slice(at)}`;
}
