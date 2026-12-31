import { expect, test } from "@playwright/test";
import { checkPhoneTabs, checkScreen, dialog, watchProblems } from "../screen";
import { emailOf } from "./constants";
import { signIn } from "./helpers";

test("todos os ecrãs: acessíveis, sem erros e sem nada fora da largura", async ({ page }, info) => {
  test.setTimeout(120_000);
  const problems = watchProblems(page);
  const policy = (await page.goto("/pt/entrar"))!.headers()["content-security-policy"];
  expect(policy).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'(;|$)/);
  await signIn(page, emailOf("screens", info.project.name));
  await expect(page.getByRole("list").first()).toBeVisible();
  await checkScreen(page, "horas");

  await page.getByRole("button", { name: "Adicionar horas" }).click();
  await checkScreen(page, "adicionar horas");
  await page.keyboard.press("Escape");

  await page.goto("/pt/projetos");
  await checkScreen(page, "projetos");
  await page.getByRole("button", { name: "Novo projeto" }).click();
  await checkScreen(page, "novo projeto");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /Ponte pedonal/ }).click();
  await expect(page.getByText("Valor no total")).toBeVisible();
  await checkScreen(page, "projeto");
  await page.getByRole("button", { name: "Adicionar período" }).click();
  await checkScreen(page, "período");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();

  for (const view of ["day", "week", "month", "billing"]) {
    await page.goto(`/pt/custos?view=${view}`);
    await page.getByRole("button", { name: "Anterior" }).click();
    if (view !== "day") await expect(page.getByRole("img", { name: /Gráfico/ })).toBeVisible();
    await checkScreen(page, `custos ${view}`);
  }
  await page.goto("/pt/conta");
  await checkScreen(page, "conta");
  await page.goto("/en/costs?view=month");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Costs");
  expect(problems).toEqual([]);
});

test("a mesma semana dá o mesmo total nos custos e na tabela do gráfico", async ({
  page,
}, info) => {
  await signIn(page, emailOf("screens", info.project.name));
  await page.goto("/pt/custos?view=week");
  await page.getByRole("button", { name: "Anterior" }).click();
  const minutes = (text: string) => {
    const [, h, m] = text.match(/(\d+)h (\d+)m/)!;
    return Number(h) * 60 + Number(m);
  };
  const cells = page.locator("table tbody tr td:last-child");
  await expect(cells.first()).toBeAttached();
  const sum = (await cells.allTextContents()).map(minutes).reduce((a, b) => a + b, 0);
  const total = await page
    .getByText("Horas no total", { exact: true })
    .first()
    .locator("..")
    .textContent();
  expect(minutes(total!)).toBe(sum);
});

test("no telemóvel o menu fica em baixo, a conta no topo e não há faixa da demo", async ({
  page,
}, info) => {
  await signIn(page, emailOf("screens", info.project.name));
  await checkPhoneTabs(page);
  await page.getByRole("banner").getByRole("button", { name: "Menu da conta" }).click();
  await expect(page.getByRole("menuitem", { name: "Conta" })).toBeVisible();
});
