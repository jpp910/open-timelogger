import { expect, test, type Locator, type Page } from "@playwright/test";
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
  await expect(page.getByText("Dados de exemplo, só neste browser.")).toBeVisible();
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
  await expect(figure(page, "Valor no total")).toContainText("149,85");
  await page.getByRole("button", { name: /31 dias/ }).click();
  await dialog(page).getByLabel("Preço por hora").fill("50");
  await dialog(page).getByRole("button", { name: "Guardar" }).click();
  await expect(dialog(page)).toContainText(/149,85\s€ passa a 166,50\s€/);
  await dialog(page).getByRole("button", { name: "Aplicar" }).click();
  await expect(figure(page, "Valor no total")).toContainText("166,50");
  await page.getByRole("button", { name: /Opções/ }).click();
  await page.getByRole("menuitem", { name: "Ver custos e exportar" }).click();
  await expect(figure(page, "A faturar")).toContainText("166,50");
  const { name, text } = await downloadCsv(page);
  expect(name).toMatch(/^X-1.*\.csv$/);
  expect(text).toContain("166,50");
});

test("fica guardado ao recarregar; repor os exemplos começa de novo", async ({ page }) => {
  await open(page);
  await page.getByLabel("O que está a fazer?").fill("Só minha");
  await page.getByRole("button", { name: "Iniciar" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("timer")).toBeVisible();
  await page.getByRole("button", { name: "Recomeçar" }).click();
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
  await page.getByRole("button", { name: "Recomeçar" }).click();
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

const nav = (page: Page) => page.getByRole("navigation");
const banner = (page: Page) => page.getByRole("region", { name: /^Demo/ });
const box = async (what: Locator) => (await what.boundingBox())!;
const start = async (page: Page) => {
  await page.getByLabel("O que está a fazer?").fill("A contar");
  await page.getByRole("button", { name: "Iniciar" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
};

test("no telemóvel o menu fica em baixo e não tapa o fim da página nem os avisos", async ({
  page,
}, info) => {
  test.skip(info.project.name === "computador", "Só no telemóvel.");
  for (const width of [360, 393]) {
    await page.setViewportSize({ width, height: 700 });
    for (const route of ["hours", "projects", "costs?view=month"]) {
      await open(page, `#/${route}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(nav(page).getByRole("link")).toHaveText(["Horas", "Projetos", "Custos"]);
      await expect(nav(page).locator("[aria-current=page]")).toHaveCount(1);
      const bar = await box(nav(page));
      expect(bar.y + bar.height).toBeCloseTo(700, 0);
      expect(bar.width).toBeCloseTo(width, 0);
      // Again while the page still grows with the hours that arrive.
      await expect(async () => {
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        const last = await box(page.locator("main > :last-child"));
        expect(last.y + last.height, route).toBeLessThan(bar.y);
      }).toPass({ timeout: 5_000 });
    }
  }
  await page.getByRole("button", { name: "Recomeçar" }).click();
  await toast(page, "Exemplos repostos");
  await page.waitForTimeout(600);
  const notice = await box(page.locator("[data-kind=done]"));
  expect(notice.y + notice.height).toBeLessThan((await box(nav(page))).y);
});

test("com o teclado do telemóvel aberto, o menu sai da frente e volta depois", async ({
  page,
}, info) => {
  test.skip(info.project.name === "computador", "Só no telemóvel.");
  await open(page);
  const keyboard = (height: number) =>
    page.evaluate((height) => {
      const visible = window.innerHeight - height;
      Object.defineProperty(window.visualViewport, "height", {
        value: visible,
        configurable: true,
      });
      window.visualViewport!.dispatchEvent(new Event("resize"));
    }, height);
  await page.getByLabel("O que está a fazer?").click();
  await expect(nav(page)).toBeVisible();
  await keyboard(300);
  await expect(nav(page)).toBeHidden();
  await keyboard(0);
  await expect(nav(page)).toBeVisible();

  // Other browsers make the whole window smaller.
  const { width, height } = page.viewportSize()!;
  await page.evaluate(() => Reflect.deleteProperty(window.visualViewport!, "height"));
  await page.setViewportSize({ width, height: height - 300 });
  await expect(nav(page)).toBeHidden();
  await page.setViewportSize({ width, height });
  await expect(nav(page)).toBeVisible();
});

test("a faixa fica por baixo do topo; ao deslizar ficam o topo e o cronómetro", async ({
  page,
}, info) => {
  const widths = info.project.name === "computador" ? [768, 1280] : [360, 393];
  await open(page);
  await start(page);
  await openTab(page, "Custos");
  for (const width of widths) {
    await page.setViewportSize({ width, height: 600 });
    await page.evaluate(() => window.scrollTo(0, 0));
    const [top, timer] = [page.getByRole("banner"), page.getByRole("region", { name: /contar/ })];
    const bar = await box(top);
    expect(bar.width).toBeCloseTo(width, 0);
    const demo = await box(banner(page));
    expect(demo.y).toBeCloseTo(bar.y + bar.height, 0);
    // A single line; on a computer, the heights of Open Transcriber.
    if (width < 768) expect(demo.height).toBeLessThan(45);
    else expect([bar.height, demo.height]).toEqual([64, 51]);
    expect((await box(timer)).y).toBeCloseTo(demo.y + demo.height, 0);

    await page.evaluate(() => window.scrollTo(0, 300));
    expect((await box(top)).y).toBeCloseTo(0, 0);
    // One pixel under the line of the top bar.
    expect(Math.abs((await box(timer)).y - bar.height)).toBeLessThanOrEqual(1);
    await expect(banner(page)).not.toBeInViewport();
  }
});

test("«Recomeçar» está no topo do telemóvel e na faixa do computador, uma só vez", async ({
  page,
}, info) => {
  await open(page);
  const place = info.project.name === "computador" ? banner(page) : page.getByRole("banner");
  const reset = page.getByRole("button", { name: "Recomeçar" });
  await expect(reset).toHaveCount(1);
  const { width, height } = await box(place.getByRole("button", { name: "Recomeçar" }));
  expect(Math.min(width, height)).toBeGreaterThanOrEqual(40);
  await start(page);
  await reset.click();
  await toast(page, "Exemplos repostos");
  await expect(page.getByRole("button", { name: "Iniciar" })).toBeVisible();
  await page.getByRole("button", { name: "EN", exact: true }).click();
  await expect(page.getByRole("button", { name: "Start over" })).toHaveCount(1);
});
