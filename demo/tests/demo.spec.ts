import { expect, test, type Page } from "@playwright/test";
import {
  addHours,
  checkScreen,
  createProject,
  dialog,
  downloadCsv,
  figure,
  openTab,
  toast,
  watchProblems,
} from "../../tests/screen";

/** Always the same day, so the numbers can be checked: Tuesday, 22 December 2026. */
async function open(page: Page, route = "") {
  await page.clock.setFixedTime(new Date("2026-12-22T15:00:00Z"));
  await page.goto(`/${route}`);
}

test("abre sem login, com exemplos, e não envia nada para fora", async ({ page }) => {
  const problems = watchProblems(page);
  const outside: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith("http://localhost:4610/")) outside.push(r.url());
    if (r.method() !== "GET") outside.push(`${r.method()} ${r.url()}`);
  });
  await open(page);
  await expect(page.getByText("Demonstração com dados inventados")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Horas", level: 1 })).toBeVisible();
  for (const name of ["Projetos", "Custos"]) await page.getByRole("link", { name }).click();
  await expect(page.getByRole("img", { name: /Gráfico/ })).toBeVisible();
  expect(outside).toEqual([]);
  expect(problems).toEqual([]);
});

test("criar um projeto, juntar horas, mudar o preço e exportar", async ({ page }) => {
  await open(page, "#/projects");
  const period = { start: "2026-12-01", end: "2026-12-31" };
  await createProject(page, { code: "X-1", name: "Meu projeto", price: "45", ...period });
  await openTab(page, "Horas");
  const hours = { project: "Meu projeto", description: "Análise" };
  await addHours(page, { ...hours, day: "2026-12-21", start: "09:00", end: "11:30" });
  await addHours(page, { ...hours, day: "2026-12-22", start: "08:00", end: "08:50" });

  await openTab(page, "Projetos");
  await page.getByRole("button", { name: /Meu projeto/ }).click();
  await expect(figure(page, "Valor no total")).toContainText("150,00");
  await page.getByRole("button", { name: /31 dias/ }).click();
  await dialog(page).getByLabel("Preço por hora").fill("50");
  await dialog(page).getByRole("button", { name: "Guardar" }).click();
  await expect(dialog(page)).toContainText(/150,00\s€ passa a 166,67\s€/);
  await dialog(page).getByRole("button", { name: "Aplicar" }).click();
  await expect(figure(page, "Valor no total")).toContainText("166,67");
  await page.getByRole("button", { name: /Opções/ }).click();
  await page.getByRole("menuitem", { name: "Ver custos e exportar" }).click();
  await expect(figure(page, "A faturar")).toContainText("166,67");
  const { name, text } = await downloadCsv(page);
  expect(name).toMatch(/^X-1.*\.csv$/);
  expect(text).toContain("166,67");
});

test("fica guardado ao recarregar; repor os exemplos começa de novo", async ({ page }) => {
  await open(page);
  await page.getByLabel("O que está a fazer?").fill("Só minha");
  await page.getByRole("button", { name: "Iniciar" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("timer")).toBeVisible();
  await page.getByRole("button", { name: "Repor os exemplos" }).click();
  await toast(page, "Exemplos repostos");
  await expect(page.getByRole("button", { name: "Iniciar" })).toBeVisible();
});

test("muda de língua sem perder o sítio", async ({ page }) => {
  await open(page, "#/costs?view=month");
  await page.getByRole("button", { name: "EN" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Costs");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText("December 2026");
});

test("todos os ecrãs: acessíveis e sem nada fora da largura", async ({ page }) => {
  test.setTimeout(60_000);
  await open(page);
  await checkScreen(page, "horas");
  for (const view of ["day", "week", "month", "billing"]) {
    await page.goto(`/#/costs?view=${view}`);
    await page.getByRole("button", { name: "Anterior" }).click();
    await expect(page.getByRole("img", { name: /Gráfico/ })).toBeVisible();
    await checkScreen(page, view);
  }
  await page.goto("/#/projects");
  await page.getByRole("button", { name: /Ponte pedonal/ }).click();
  await checkScreen(page, "projeto");
});

test("um aviso não tapa os botões e desaparece mesmo com o ponteiro em cima", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Repor os exemplos" }).click();
  const notice = page.locator("[data-kind=done]");
  await expect(notice).toBeVisible();
  // Until it stops moving.
  await page.waitForTimeout(600);
  const box = (await notice.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  const under = await page.evaluate(
    ([x, y]) => !document.elementFromPoint(x!, y!)?.closest("[data-sonner-toast]"),
    [x, y],
  );
  expect(under).toBe(true);
  await expect(notice).toBeHidden({ timeout: 8_000 });
});
