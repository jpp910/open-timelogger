import { readFile } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";
import { E2E_OUTBOX, PASSWORD } from "./constants";

type Email = { kind: string; to: string; subject: string; text: string };

const emails = async (to: string, kind: string) =>
  (await readFile(E2E_OUTBOX, "utf8").catch(() => ""))
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Email)
    .filter((e) => e.to === to && e.kind === kind);

export const countEmails = async (to: string, kind: string) => (await emails(to, kind)).length;

export async function nextEmail(to: string, kind: string, after: number) {
  await expect.poll(() => countEmails(to, kind), { timeout: 15_000 }).toBeGreaterThan(after);
  return (await emails(to, kind))[after]!;
}

export const linkIn = (email: Email) => email.text.match(/https?:\/\/\S+/)![0];

export async function fillSignIn(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

export async function signIn(page: Page, email: string, password = PASSWORD) {
  const before = await countEmails(email, "code");
  await page.goto("/pt/entrar");
  await fillSignIn(page, email, password);
  await expect(page).toHaveURL(/\/pt\/codigo$/);
  const { subject } = await nextEmail(email, "code", before);
  await page.getByLabel("Código").fill(subject.match(/\d{6}/)![0]);
  await page.getByRole("button", { name: "Verificar" }).click();
  await expect(page).toHaveURL(/\/pt\/horas$/);
}

export const today = () => new Date().toLocaleDateString("sv", { timeZone: "Europe/Lisbon" });
export const daysAgo = (n: number) =>
  new Date(Date.now() - n * 86_400_000).toLocaleDateString("sv", { timeZone: "Europe/Lisbon" });
