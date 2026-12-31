import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

// What a person does on the screens. The app and the demo have the same ones, so both run these.

export const toast = (page: Page, text: string | RegExp) =>
  expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();

export const dialog = (page: Page) => page.getByRole("dialog");

/** Changes tab and waits for the new screen: both may have a button with the same name. */
export async function openTab(page: Page, name: string) {
  await page.getByRole("navigation").getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

export async function chooseProject(scope: ReturnType<typeof dialog> | Page, name: string) {
  const page = "page" in scope ? scope.page() : scope;
  await scope.getByRole("combobox", { name: "Projeto" }).click();
  await page.getByRole("option", { name }).click();
}

export async function createProject(
  page: Page,
  p: { code: string; name: string; price: string; start: string; end: string },
) {
  await page.getByRole("button", { name: "Novo projeto" }).click();
  const form = dialog(page);
  await form.getByLabel("Código").fill(p.code);
  await form.getByLabel("Nome").fill(p.name);
  await form.getByLabel("Início").fill(p.start);
  await form.getByLabel("Fim").fill(p.end);
  await form.getByLabel("Preço por hora").fill(p.price);
  await form.getByRole("button", { name: "Criar projeto" }).click();
  await toast(page, "Projeto criado");
  await expect(form).toBeHidden();
}

export async function addHours(
  page: Page,
  h: { project: string; description: string; day: string; start: string; end: string },
) {
  await page.getByRole("button", { name: "Adicionar horas" }).click();
  const form = dialog(page);
  await chooseProject(form, h.project);
  await form.getByLabel("Descrição").fill(h.description);
  await form.getByLabel("Dia").fill(h.day);
  await form.getByLabel("Início").fill(h.start);
  await form.getByLabel("Fim").fill(h.end);
  await form.getByRole("button", { name: "Guardar" }).click();
  await expect(form).toBeHidden();
}

/** The box with this title ("A faturar") and its value. */
export const figure = (page: Page, label: string) =>
  page.getByRole("main").getByText(label, { exact: true }).locator("..");

export async function downloadCsv(page: Page) {
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar para a fatura" }).click();
  const download = await waiting;
  return {
    name: download.suggestedFilename(),
    text: await readFile(await download.path(), "utf8"),
  };
}

/** On a phone the three areas are at the bottom, whole. Only the demo has a banner. */
export async function checkPhoneTabs(page: Page) {
  await page.setViewportSize({ width: 393, height: 700 });
  const bar = (await page.getByRole("navigation").boundingBox())!;
  expect(bar.y + bar.height).toBeCloseTo(700, 0);
  await expect(page.getByRole("navigation").getByRole("link")).toHaveCount(3);
  await expect(page.getByRole("banner").getByText("timelogger")).toBeVisible();
  await expect(page.getByRole("region", { name: /^Demo/ })).toHaveCount(0);
}

/** Automatic accessibility check, nothing wider than the screen, and nothing small to press. */
export async function checkScreen(page: Page, where: string) {
  // Half-faded text would count as low contrast.
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => {
      const endless = a.effect?.getComputedTiming().endTime === Infinity;
      return endless || a.playState === "finished";
    }),
  );
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target).join(" | ")}`),
  ).toEqual([]);
  const sizes = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    screen: window.innerWidth,
    small: [...document.querySelectorAll("main button, main input, [role=dialog] button")]
      .filter(
        (e) =>
          e.checkVisibility() &&
          !e.closest("[hidden], [aria-hidden=true]") &&
          e.getAttribute("role") !== "switch",
      )
      .filter((e) => {
        const { height, width } = e.getBoundingClientRect();
        return width > 1 && height < 40;
      })
      .map((e) => e.outerHTML.slice(0, 120)),
  }));
  expect(sizes.page, `${where}: wider than the screen`).toBeLessThanOrEqual(sizes.screen);
  expect(sizes.small, where).toEqual([]);
}

/** Whatever the page complains about: errors, refused by the security policy, failed requests. */
export function watchProblems(page: Page) {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(e.message));
  return problems;
}
