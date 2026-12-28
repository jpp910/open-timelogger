import { expect, test } from "@playwright/test";
import { checkScreen } from "../screen";
import { emailOf, PASSWORD } from "./constants";
import { countEmails, fillSignIn, linkIn, nextEmail, signIn } from "./helpers";

test("sem entrar, nenhum ecrã nem pedido mostra horas", async ({ page, request }) => {
  for (const path of ["horas", "projetos", "custos", "conta", "pessoas"]) {
    await page.goto(`/pt/${path}`);
    await expect(page).toHaveURL(/\/pt\/entrar$/);
  }
  const base = await request.get("/api/data?type=base");
  expect(base.status()).toBe(401);
  expect(base.headers()["x-robots-tag"]).toBe("noindex, nofollow");
  const command = { command: { type: "periods.ensure" } };
  const sameSite = { headers: { Origin: "http://localhost:3400" } };
  const post = (options: object) => request.post("/api/command", { data: command, ...options });
  expect((await post(sameSite)).status()).toBe(401);
  expect((await post({ headers: { Origin: "https://outro.example" } })).status()).toBe(403);
});

test("entra com password e código, e sair fecha a porta", async ({ page }, info) => {
  await signIn(page, emailOf("auth", info.project.name));
  await page.getByRole("button", { name: "Menu da conta" }).click();
  await page.getByRole("menuitem", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/pt\/entrar$/);
  await page.goto("/pt/horas");
  await expect(page).toHaveURL(/\/pt\/entrar$/);
});

test("password errada e conta que não existe dão a mesma resposta", async ({ page }, info) => {
  await page.goto("/pt/entrar");
  for (const email of [emailOf("auth", info.project.name), `ninguem.${info.project.name}@x.test`]) {
    await fillSignIn(page, email, "password-errada-1");
    await expect(page.getByText("Email ou password incorretos.")).toBeVisible();
    await page.reload();
  }
});

test("só a password não chega: um código errado não entra", async ({ page }, info) => {
  const email = emailOf("auth", info.project.name);
  const before = await countEmails(email, "code");
  await page.goto("/pt/entrar");
  await fillSignIn(page, email);
  const right = (await nextEmail(email, "code", before)).subject.match(/\d{6}/)![0];
  await page.getByLabel("Código").fill(right === "000000" ? "000001" : "000000");
  await page.getByRole("button", { name: "Verificar" }).click();
  await expect(page.getByText("Código incorreto")).toBeVisible();
  await page.goto("/pt/horas");
  await expect(page).toHaveURL(/\/pt\/entrar$/);
});

test("recuperar a password: o link muda-a e só serve uma vez", async ({ page }, info) => {
  const email = emailOf("leaving", info.project.name);
  await page.goto("/pt/recuperar");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Enviar link" }).click();
  await expect(page.getByText("Verifique o seu email")).toBeVisible();
  const link = linkIn(await nextEmail(email, "reset", 0));
  await page.goto(link);
  await page.getByLabel("Nova password").fill("Password1234!");
  await page.getByLabel("Confirmar password").fill("Password1234!");
  await page.getByRole("button", { name: "Guardar password" }).click();
  await expect(page.getByText("já apareceu numa fuga de dados")).toBeVisible();
  await page.getByLabel("Nova password").fill("uma-password-nova-7");
  await page.getByLabel("Confirmar password").fill("uma-password-nova-7");
  await page.getByRole("button", { name: "Guardar password" }).click();
  await expect(page.getByText("Password definida")).toBeVisible();
  await page.goto(link);
  await expect(page.getByText("Link inválido")).toBeVisible();
  await page.goto("/pt/entrar");
  await fillSignIn(page, email, PASSWORD);
  await expect(page.getByText("Email ou password incorretos.")).toBeVisible();
});

test("os ecrãs de entrada são acessíveis, nas duas línguas", async ({ page }) => {
  for (const path of [
    "/pt/entrar",
    "/en/sign-in",
    "/pt/recuperar",
    "/pt/privacidade",
    "/en/privacy",
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await checkScreen(page, path);
  }
});
