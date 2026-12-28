import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { checkScreen, dialog, toast } from "../screen";
import { emailOf, PASSWORD } from "./constants";
import { fillSignIn, linkIn, nextEmail, signIn } from "./helpers";

test("exportar os dados pede a password e traz só os da própria conta", async ({ page }, info) => {
  const email = emailOf("account", info.project.name);
  await signIn(page, email);
  await page.goto("/pt/conta");
  await page.getByRole("button", { name: "Exportar os meus dados" }).click();
  await dialog(page)
    .getByLabel(/Escreva a sua password/)
    .fill("errada-errada-1");
  await dialog(page).getByRole("button", { name: "Exportar os meus dados" }).click();
  await expect(dialog(page)).toContainText("A password não está correta.");
  await dialog(page)
    .getByLabel(/Escreva a sua password/)
    .fill(PASSWORD);
  const waiting = page.waitForEvent("download");
  await dialog(page).getByRole("button", { name: "Exportar os meus dados" }).click();
  const text = await readFile(await (await waiting).path(), "utf8");
  const data = JSON.parse(text);
  expect(data.account.email).toBe(email);
  expect(data.projects).toHaveLength(3);
  expect(data.entries.length).toBeGreaterThan(50);
  expect(text).not.toContain('password":');
});

test("apagar a conta apaga tudo e já não se entra", async ({ page }, info) => {
  const email = emailOf("account", info.project.name);
  await signIn(page, email);
  await page.goto("/pt/conta");
  await page.getByRole("button", { name: "Apagar a conta" }).click();
  await dialog(page)
    .getByLabel(/Escreva a sua password/)
    .fill(PASSWORD);
  await dialog(page).getByRole("button", { name: "Apagar tudo" }).click();
  await expect(page).toHaveURL(/\/pt\/entrar/);
  await fillSignIn(page, email);
  await expect(page.getByText("Email ou password incorretos.")).toBeVisible();
});

test("convidar alguém: cria conta, começa sem horas e não vê a lista de pessoas", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(90_000);
  const guest = `convidado.${info.project.name}@example.test`;
  await signIn(page, emailOf("admin", info.project.name));
  await page.goto("/pt/pessoas");
  const asAdmin = page.getByRole("switch", { name: /Administrador/ });
  await expect(asAdmin).not.toBeChecked();
  await page.getByLabel("Email da pessoa").fill(guest);
  await page.getByRole("button", { name: "Convidar" }).click();
  await toast(page, "Convite enviado");
  await expect(page.getByText(guest).first()).toBeVisible();
  await checkScreen(page, "pessoas");

  const { userAgent, viewport } = info.project.use;
  const context = await browser.newContext({
    userAgent,
    viewport,
    locale: "pt-PT",
    baseURL: info.project.use.baseURL,
  });
  const other = await context.newPage();
  const link = linkIn(await nextEmail(guest, "invite", 0));
  await other.goto(link);
  await other.getByLabel("Nome").fill("Convidado");
  await other.getByLabel("Nova password").fill("a-minha-password-9");
  await other.getByLabel("Confirmar password").fill("a-minha-password-9");
  await other.getByRole("button", { name: "Criar conta" }).click();
  await expect(other.getByText("Conta criada")).toBeVisible();
  await signIn(other, guest, "a-minha-password-9");
  await expect(other.getByText("Comece por criar um projeto")).toBeVisible();
  await other.goto("/pt/pessoas");
  await expect(other).toHaveURL(/\/pt\/horas$/);

  // Disabled: the open session stops at once.
  await page.reload();
  await page
    .getByRole("listitem")
    .filter({ hasText: guest })
    .getByRole("button", { name: "Desativar" })
    .click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Desativar" }).click();
  await toast(page, "Guardado");
  await other.goto("/pt/horas");
  await expect(other).toHaveURL(/\/pt\/entrar$/);
  await context.close();
});
