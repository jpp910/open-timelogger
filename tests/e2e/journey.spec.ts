import { expect, test } from "@playwright/test";
import {
  addHours,
  chooseProject,
  createProject,
  dialog,
  downloadCsv,
  figure,
  openTab,
  toast,
  watchProblems,
} from "../screen";
import { emailOf } from "./constants";
import { daysAgo, signIn } from "./helpers";

test("do projeto à fatura: horas, mudança de preço, período faturado e CSV", async ({
  page,
}, info) => {
  // The longest journey: on a busy computer 90 s were not always enough.
  test.setTimeout(150_000);
  const problems = watchProblems(page);
  await signIn(page, emailOf("journey", info.project.name));
  await expect(page.getByText("Comece por criar um projeto")).toBeVisible();

  await openTab(page, "Projetos");
  const [start, end] = [daysAgo(40), daysAgo(11)];
  await createProject(page, { code: "T-1", name: "Teste", price: "45,50", start, end });

  // 1h20 at 45.50 = 60.67 (60.666…, rounded).
  await openTab(page, "Horas");
  const hours = { project: "Teste", start: "09:00", end: "10:20" };
  await addHours(page, { ...hours, description: "Dentro", day: daysAgo(12) });
  // The next period starts by itself the day after.
  await addHours(page, { ...hours, description: "No seguinte", day: daysAgo(3) });
  await expect(page.getByRole("button", { name: /No seguinte/ })).toContainText("60,67");

  // New price in the first period: only its hours change, after a warning.
  await openTab(page, "Projetos");
  await page.getByRole("button", { name: /^Teste/ }).click();
  await expect(figure(page, "Valor no total")).toContainText("121,34");
  const first = page.getByRole("listitem").filter({ hasText: "30 dias" });
  await first.getByRole("button").first().click();
  await dialog(page).getByLabel("Preço por hora").fill("60");
  await dialog(page).getByRole("button", { name: "Guardar" }).click();
  await expect(dialog(page)).toContainText("1 registo muda de preço (1h 20m).");
  await expect(dialog(page)).toContainText(/60,67\s€ passa a 80,00\s€/);
  await dialog(page).getByRole("button", { name: "Aplicar" }).click();
  await toast(page, "Período guardado");
  await expect(figure(page, "Valor no total")).toContainText("140,67");

  // Invoiced: closed to changes.
  await first.getByRole("button", { name: /Opções/ }).click();
  await page.getByRole("menuitem", { name: "Marcar como faturado" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Marcar como faturado" }).click();
  await expect(first).toContainText("faturado");
  await first.getByRole("button", { name: /Opções/ }).click();
  await page.getByRole("menuitem", { name: "Ver custos e exportar" }).click();
  await expect(figure(page, "Faturado")).toContainText("80,00");
  await page.getByRole("button", { name: /Dentro/ }).click();
  await dialog(page).getByLabel("Fim").fill("12:00");
  await dialog(page).getByRole("button", { name: "Guardar" }).click();
  await expect(dialog(page)).toContainText("Este período já está faturado.");
  await dialog(page).getByRole("button", { name: "Cancelar" }).click();

  const csv = await downloadCsv(page);
  expect(csv.name).toMatch(/^T-1.*\.csv$/);
  expect(csv.text).toContain("Dentro");
  expect(csv.text).toContain("80,00");
  expect(csv.text).not.toContain("No seguinte");
  expect(problems).toEqual([]);
});

test("o cronómetro continua a contar noutro ecrã e depois de recarregar", async ({
  page,
}, info) => {
  await signIn(page, emailOf("journey", info.project.name));
  await page.getByLabel("O que está a fazer?").fill("A contar");
  await page.getByRole("button", { name: "Iniciar" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  await openTab(page, "Custos");
  await expect(page.getByRole("region", { name: "Cronómetro a contar" })).toContainText("A contar");
  await page.reload();
  await page.getByRole("region", { name: "Cronómetro a contar" }).getByRole("button").click();
  await toast(page, "Registo guardado");
  await openTab(page, "Horas");
  await expect(page.getByRole("button", { name: /A contar/ })).toBeVisible();
});

test("horas fora de período veem-se nos custos, e as de outro preço corrigem-se", async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  await signIn(page, emailOf("journey", info.project.name));
  await openTab(page, "Projetos");
  const dates = { start: daysAgo(60), end: daysAgo(31) };
  await createProject(page, { code: "T-2", name: "Avisos", price: "40", ...dates });
  await page.getByRole("button", { name: /^Avisos/ }).click();
  const editProject = async (auto: boolean) => {
    await page.getByRole("button", { name: "Editar", exact: true }).click();
    const toggle = dialog(page).getByRole("switch", { name: /período seguinte/ });
    if ((await toggle.isChecked()) !== auto) await toggle.click();
    await dialog(page).getByRole("button", { name: "Guardar" }).click();
    await toast(page, "Projeto guardado");
    await expect(dialog(page)).toBeHidden();
  };
  await editProject(false);
  // Without the following periods, the hours after the first one are outside.
  for (;;) {
    const later = page.getByRole("button", { name: /Opções/ });
    const count = await later.count();
    if (count === 1) break;
    await later.first().click();
    await page.getByRole("menuitem", { name: "Apagar período" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Apagar período" }).click();
    await expect(later).toHaveCount(count - 1);
  }
  await openTab(page, "Horas");
  const hours = { project: "Avisos", start: "09:00", end: "10:00" };
  await addHours(page, { ...hours, description: "Depois", day: daysAgo(20) });

  await openTab(page, "Projetos");
  await page.getByRole("button", { name: /^Avisos/ }).click();
  await expect(page.getByText("Horas fora de período")).toBeVisible();
  const first = page.getByRole("listitem").filter({ hasText: "30 dias" });
  await first.getByRole("button", { name: /Opções/ }).click();
  await page.getByRole("menuitem", { name: "Ver custos e exportar" }).click();
  await expect(page.getByText("Horas fora de período")).toBeVisible();

  // The price goes up, and the next period, created by itself, finds hours at the old one.
  await openTab(page, "Projetos");
  await page.getByRole("button", { name: /^Avisos/ }).click();
  await first.getByRole("button").first().click();
  await dialog(page).getByLabel("Preço por hora").fill("50");
  await dialog(page).getByRole("button", { name: "Guardar" }).click();
  await toast(page, "Período guardado");
  await editProject(true);
  const next = page.getByRole("listitem").filter({ hasText: "outro preço" });
  await next.getByRole("button").first().click();
  await dialog(page)
    .getByRole("switch", { name: /Usar este preço/ })
    .click();
  await dialog(page).getByRole("button", { name: "Guardar" }).click();
  await expect(dialog(page)).toContainText(/40,00\s€ passa a 50,00\s€/);
  await dialog(page).getByRole("button", { name: "Aplicar" }).click();
  await expect(next).toHaveCount(0);
  await expect(figure(page, "Valor no total")).toContainText("50,00");
});

test("com a aplicação aberta em dois sítios, só se grava o que foi mostrado", async ({
  page,
  context,
}, info) => {
  test.setTimeout(90_000);
  await signIn(page, emailOf("journey", info.project.name));
  await openTab(page, "Projetos");
  const dates = { start: daysAgo(40), end: daysAgo(2) };
  await createProject(page, { code: "T-3", name: "Dois", price: "40", ...dates });
  await openTab(page, "Horas");
  const hours = { project: "Dois", start: "09:00", end: "10:00", day: daysAgo(5) };
  await addHours(page, { ...hours, description: "Primeiro" });

  const openPeriod = async (p: typeof page) => {
    await p.goto("/pt/projetos");
    await p.getByRole("button", { name: /^Dois/ }).click();
    return p.getByRole("listitem").filter({ hasText: "39 dias" });
  };
  const row = await openPeriod(page);
  await row.getByRole("button").first().click();
  await dialog(page).getByLabel("Preço por hora").fill("50");
  await dialog(page).getByRole("button", { name: "Guardar" }).click();
  await expect(dialog(page)).toContainText(/40,00\s€ passa a 50,00\s€/);

  // More hours on the other device, before confirming here.
  const other = await context.newPage();
  await other.goto("/pt/horas");
  await addHours(other, { ...hours, description: "Segundo", start: "11:00", end: "12:00" });
  await dialog(page).getByRole("button", { name: "Aplicar" }).click();
  await expect(dialog(page)).toContainText("As horas mudaram entretanto");
  await expect(dialog(page)).toContainText(/80,00\s€ passa a 100,00\s€/);
  await dialog(page).getByRole("button", { name: "Aplicar" }).click();
  await toast(page, "Período guardado");
  await expect(figure(page, "Valor no total")).toContainText("100,00");

  // A form opened before a change on the other device does not undo it.
  await row.getByRole("button").first().click();
  const there = await openPeriod(other);
  await there.getByRole("button").first().click();
  await dialog(other).getByLabel("Preço por hora").fill("60");
  await dialog(other).getByRole("button", { name: "Guardar" }).click();
  await dialog(other).getByRole("button", { name: "Aplicar" }).click();
  await toast(other, "Período guardado");
  await dialog(page).getByLabel("Horas previstas").fill("10");
  await dialog(page).getByRole("button", { name: "Guardar" }).click();
  await expect(dialog(page)).toContainText("Isto foi alterado entretanto");
});

test("um ecrã antigo não desfaz horas, projetos nem cronómetros mudados noutro sítio", async ({
  page,
  context,
}, info) => {
  test.setTimeout(90_000);
  await signIn(page, emailOf("journey", info.project.name));
  await openTab(page, "Projetos");
  const dates = { start: daysAgo(40), end: daysAgo(2) };
  await createProject(page, { code: "T-4", name: "Antigo", price: "40", ...dates });
  await openTab(page, "Horas");
  const hours = { project: "Antigo", start: "09:00", end: "12:00", day: daysAgo(4) };
  await addHours(page, { ...hours, description: "Corrigido" });
  const other = await context.newPage();

  // The entry: 3 hours here, corrected to 1 hour there.
  const row = (p: typeof page) => p.getByRole("button", { name: /Corrigido/ });
  await row(page).click();
  await other.goto("/pt/horas");
  await row(other).click();
  await dialog(other).getByLabel("Fim").fill("10:00");
  await dialog(other).getByRole("button", { name: "Guardar" }).click();
  await toast(other, "Registo guardado");
  await dialog(page).getByLabel("Descrição").fill("Corrigido e com texto");
  await dialog(page).getByRole("button", { name: "Guardar" }).click();
  await expect(dialog(page)).toContainText("Isto foi alterado entretanto");
  await dialog(page).getByRole("button", { name: "Cancelar" }).click();
  await expect(row(page)).toContainText("40,00");

  // The invoice file and the total on screen.
  const costs = async (p: typeof page) => {
    await p.goto("/pt/projetos");
    await p.getByRole("button", { name: /^Antigo/ }).click();
    const first = p.getByRole("listitem").filter({ hasText: "39 dias" });
    await first.getByRole("button", { name: /Opções/ }).click();
    await p.getByRole("menuitem", { name: "Ver custos e exportar" }).click();
  };
  await costs(page);
  await expect(figure(page, "A faturar")).toContainText("40,00");
  await addHours(other, { ...hours, description: "Mais", start: "14:00", end: "16:00" });
  const csv = await downloadCsv(page);
  expect(csv.text).toContain("120,00");
  await toast(page, "As horas mudaram entretanto");
  await expect(figure(page, "A faturar")).toContainText("120,00");

  // The price on screen is the price saved.
  await openTab(page, "Horas");
  await page.getByRole("button", { name: "Adicionar horas" }).click();
  await chooseProject(dialog(page), "Antigo");
  await dialog(page).getByLabel("Dia").fill(daysAgo(5));
  await dialog(page).getByLabel("Início").fill("09:00");
  await dialog(page).getByLabel("Fim").fill("10:00");
  await expect(dialog(page)).toContainText(/40,00\s€\/h/);
  await costs(other);
  await other.getByRole("button", { name: "Ajustar datas e preço" }).click();
  await dialog(other).getByLabel("Preço por hora").fill("60");
  await dialog(other).getByRole("button", { name: "Guardar" }).click();
  await dialog(other).getByRole("button", { name: "Aplicar" }).click();
  await toast(other, "Período guardado");
  await dialog(page).getByRole("button", { name: "Guardar" }).click();
  await expect(dialog(page)).toContainText("O preço desse dia mudou entretanto");
  await expect(dialog(page)).toContainText(/60,00\s€\/h/);
  await dialog(page).getByRole("button", { name: "Guardar" }).click();
  await expect(dialog(page)).toBeHidden();

  // The timer: stopped there, and another one started.
  await page.getByLabel("O que está a fazer?").fill("Primeiro cronómetro");
  await page.getByRole("button", { name: "Iniciar" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  await other.goto("/pt/horas");
  await other.getByRole("button", { name: "Parar" }).click();
  await toast(other, "Registo guardado");
  await other.getByLabel("O que está a fazer?").fill("Segundo cronómetro");
  await other.getByRole("button", { name: "Iniciar" }).click();
  await expect(other.getByRole("timer")).toBeVisible();
  await page.getByLabel("O que está a fazer?").fill("Texto do antigo");
  await page.getByLabel("O que está a fazer?").blur();
  await toast(page, "O cronómetro mudou entretanto");
  await expect(page.getByLabel("O que está a fazer?")).toHaveValue("Segundo cronómetro");
  await page.getByRole("button", { name: "Parar" }).click();
  await toast(page, "Registo guardado");
  await expect(page.getByRole("button", { name: /Segundo cronómetro/ })).toBeVisible();
});

test("a descrição do cronómetro segue a mais recente e não se perde com a ligação lenta", async ({
  page,
  context,
}, info) => {
  test.setTimeout(90_000);
  await signIn(page, emailOf("journey", info.project.name));
  await openTab(page, "Projetos");
  const dates = { start: daysAgo(10), end: daysAgo(-10) };
  await createProject(page, { code: "T-5", name: "Lento", price: "40", ...dates });
  await openTab(page, "Horas");
  const field = (p: typeof page) => p.getByLabel("O que está a fazer?");
  const write = async (p: typeof page, text: string) => {
    await field(p).fill(text);
    const saved = p.waitForResponse((r) => r.url().includes("/api/command"));
    await field(p).blur();
    await saved;
  };
  await field(page).fill("Primeira");
  await page.getByRole("button", { name: "Iniciar" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  const other = await context.newPage();
  await other.goto("/pt/horas");

  // Changed there, and here someone was writing: the newer one stays, in the field too.
  await write(other, "Segunda");
  await write(page, "Texto do antigo");
  await toast(page, "O cronómetro mudou entretanto");
  await expect(field(page)).toHaveValue("Segunda");
  await field(page).focus();
  await field(page).blur();

  // Changed there again; back here, the screen refreshes and the field with it.
  await write(other, "Terceira");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(field(page)).toHaveValue("Terceira");

  // Three descriptions in a row on a slow connection: all from this screen.
  await page.route("**/api/command", async (route) => {
    await new Promise((done) => setTimeout(done, 1_500));
    // The route may have been taken off meanwhile.
    await route.continue().catch(() => undefined);
  });
  const notices = page.locator("[data-sonner-toast]").filter({ hasText: "mudou entretanto" });
  await expect(notices).toHaveCount(0, { timeout: 15_000 });
  await field(page).fill("Quarta");
  await field(page).blur();
  await field(page).fill("Quinta");
  await field(page).blur();
  await field(page).fill("Sexta");
  await page.getByRole("button", { name: "Parar" }).click();
  // Three saves and the stop, 1.5 s each.
  await expect(page.getByRole("button", { name: /Sexta/ })).toBeVisible({ timeout: 15_000 });
  await expect(notices).toHaveCount(0);
  await page.unroute("**/api/command");

  // Changed there while this screen stayed open: stopping here, without writing, keeps it.
  await field(page).fill("Um");
  await page.getByRole("button", { name: "Iniciar" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  await other.goto("/pt/horas");
  await write(other, "Mais recente");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(field(page)).toHaveValue("Mais recente");
  await page.getByRole("button", { name: "Parar" }).click();
  await expect(page.getByRole("button", { name: /Mais recente/ })).toBeVisible();
});

test("parar logo a seguir a uma mudança grava o que está no ecrã, também com a ligação lenta", async ({
  page,
}, info) => {
  test.setTimeout(150_000);
  await signIn(page, emailOf("journey", info.project.name));
  await openTab(page, "Projetos");
  const dates = { start: daysAgo(10), end: daysAgo(-10) };
  for (const [code, name] of [
    ["S-1", "Origem"],
    ["S-2", "Destino"],
    ["S-3", "Final"],
  ] as const) {
    await createProject(page, { code, name, price: "40", ...dates });
  }
  await openTab(page, "Horas");
  const main = page.getByRole("main");
  const field = page.getByLabel("O que está a fazer?");
  const stop = page.getByRole("button", { name: "Parar" });
  const entry = (text: string) => page.getByRole("button", { name: new RegExp(text) });
  const start = async (text: string) => {
    await field.fill(text);
    await chooseProject(main, "Origem");
    await page.getByRole("button", { name: "Iniciar" }).click();
    await expect(page.getByRole("timer")).toBeVisible();
  };
  const slow = () =>
    page.route("**/api/**", async (route) => {
      await new Promise((done) => setTimeout(done, 1_500));
      // The route may have been taken off meanwhile.
      await route.continue().catch(() => undefined);
    });
  const fast = () => page.unroute("**/api/**");
  const saved = { timeout: 20_000 };
  /** The entry has this project, and its dialog says whether it counts for the invoice. */
  const check = async (text: string, name: string, billable: boolean) => {
    await expect(entry(text)).toBeVisible(saved);
    await expect(page.getByRole("timer")).toBeHidden();
    await fast();
    await expect(entry(text)).toContainText(name);
    await entry(text).click();
    await expect(dialog(page).getByRole("switch")).toBeChecked({ checked: billable });
    await dialog(page).getByRole("button", { name: "Cancelar" }).click();
  };

  // Another project, not billable, and stop at once.
  await start("Caso um");
  await slow();
  await chooseProject(main, "Destino");
  await main.getByRole("switch").click();
  await stop.click();
  await check("Caso um", "Destino", false);

  // Two projects in a row: the last one counts.
  await start("Caso dois");
  await slow();
  await chooseProject(main, "Destino");
  await chooseProject(main, "Final");
  await stop.click();
  await check("Caso dois", "Final", true);

  // The project could not be saved: the timer keeps running, and stopping again saves it.
  await start("Caso três");
  await page.route("**/api/command", async (route) => {
    await new Promise((done) => setTimeout(done, 1_000));
    await route.abort();
  });
  await chooseProject(main, "Destino");
  await stop.click();
  await expect(stop).toBeEnabled({ timeout: 10_000 });
  await expect(page.getByRole("timer")).toBeVisible();
  await expect(entry("Caso três")).toHaveCount(0);
  await page.unroute("**/api/command");
  await stop.click();
  await check("Caso três", "Destino", true);

  // A description written, saved, and put back as it was while it was being saved.
  await start("Caso quatro");
  await slow();
  await field.fill("Engano");
  await field.blur();
  await field.fill("Caso quatro");
  await stop.click();
  await check("Caso quatro", "Origem", true);
  await expect(entry("Engano")).toHaveCount(0);

  // The bar at the top of the other screens stops it the same way.
  await start("Caso cinco");
  await page.route("**/api/command", async (route) => {
    await new Promise((done) => setTimeout(done, 3_000));
    // The route may have been taken off meanwhile.
    await route.continue().catch(() => undefined);
  });
  await field.fill("Pela barra");
  await chooseProject(main, "Destino");
  await main.getByRole("switch").click();
  await openTab(page, "Projetos");
  const bar = page.getByRole("region", { name: "Cronómetro" });
  await expect(bar).toContainText("Pela barra");
  await bar.getByRole("button", { name: "Parar" }).click();
  await expect(bar).toBeHidden(saved);
  await page.unroute("**/api/command");
  await openTab(page, "Horas");
  await check("Pela barra", "Destino", false);
});

test("com o pedido de parar preso 8 segundos, contam só os segundos até ao clique", async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  await signIn(page, emailOf("journey", info.project.name));
  await openTab(page, "Projetos");
  const dates = { start: daysAgo(10), end: daysAgo(-10) };
  await createProject(page, { code: "F-1", name: "Fim", price: "40", ...dates });
  await openTab(page, "Horas");
  await page.getByLabel("O que está a fazer?").fill("Preso");
  await chooseProject(page.getByRole("main"), "Fim");
  await page.getByRole("button", { name: "Iniciar" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  await page.route("**/api/command", async (route) => {
    await new Promise((done) => setTimeout(done, 8_000));
    await route.continue().catch(() => undefined);
  });
  const clicked = Date.now();
  await page.getByRole("button", { name: "Parar" }).click();
  await expect(page.getByRole("button", { name: /Preso/ })).toBeVisible({ timeout: 20_000 });
  const range = { from: daysAgo(1), to: daysAgo(-1) };
  const response = await page.request.get(
    `/api/data?type=entries&from=${range.from}&to=${range.to}`,
  );
  const entries = (await response.json()) as { description: string; endedAt: string }[];
  const { endedAt } = entries.find((e) => e.description === "Preso")!;
  expect(Math.abs(Date.parse(endedAt) - clicked)).toBeLessThan(3_000);
});

test("se a resposta se perder, o ecrã mostra o que ficou gravado e repetir não duplica horas", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  await signIn(page, emailOf("journey", info.project.name));
  await openTab(page, "Projetos");
  const dates = { start: daysAgo(10), end: daysAgo(-10) };
  await createProject(page, { code: "R-1", name: "Resposta", price: "40", ...dates });
  await openTab(page, "Horas");
  const main = page.getByRole("main");
  /** The server saves; the answer never arrives (`hang`) or the connection drops. */
  const lose = (hang = false) =>
    page.route("**/api/command", async (route) => {
      await route.fetch();
      if (!hang) await route.abort();
    });
  const entries = async (text: string) => {
    const query = `type=entries&from=${daysAgo(2)}&to=${daysAgo(-1)}`;
    const all = (await (await page.request.get(`/api/data?${query}`)).json()) as {
      description: string;
    }[];
    return all.filter((e) => e.description === text).length;
  };

  // Stop: the timer leaves the screen by itself, instead of counting hours that nobody keeps.
  await page.getByLabel("O que está a fazer?").fill("Sem resposta");
  await chooseProject(main, "Resposta");
  await page.getByRole("button", { name: "Iniciar" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  await lose(true);
  await page.getByRole("button", { name: "Parar" }).click();
  // The screen gives up after 20 seconds.
  await expect(page.getByRole("timer")).toBeHidden({ timeout: 30_000 });
  await toast(page, "Não foi possível confirmar");
  await expect(main.getByRole("button", { name: /Sem resposta/ })).toBeVisible();
  await page.unroute("**/api/command");
  expect(await entries("Sem resposta")).toBe(1);

  // A form sent twice.
  await page.getByRole("button", { name: "Adicionar horas" }).click();
  const form = dialog(page);
  await chooseProject(form, "Resposta");
  await form.getByLabel("Descrição").fill("Repetido");
  await form.getByLabel("Dia").fill(daysAgo(1));
  await form.getByLabel("Início").fill("09:00");
  await form.getByLabel("Fim").fill("10:00");
  await lose();
  await form.getByRole("button", { name: "Guardar" }).click();
  await expect(form).toContainText("Não foi possível confirmar");
  await page.unroute("**/api/command");
  expect(await entries("Repetido")).toBe(1);
  await form.getByRole("button", { name: "Guardar" }).click();
  await expect(form).toBeHidden();
  expect(await entries("Repetido")).toBe(1);

  // Without saying how the row was, the server changes nothing.
  const response = await page.request.post("/api/command", {
    data: { command: { type: "entry.delete", id: "x" } },
    headers: { Origin: "http://localhost:3400" },
  });
  expect(response.status()).toBe(400);
});

test("uma resposta antiga que chega tarde não tira o cronómetro do ecrã", async ({
  page,
}, info) => {
  await signIn(page, emailOf("journey", info.project.name));
  await openTab(page, "Projetos");
  const dates = { start: daysAgo(10), end: daysAgo(-10) };
  await createProject(page, { code: "V-1", name: "Tardia", price: "40", ...dates });
  // What the page asks for when it opens is answered now and arrives 4 seconds later.
  let first = true;
  let arrived = false;
  await page.route("**/api/data?type=base", async (route) => {
    if (!first) return route.continue();
    first = false;
    const response = await route.fetch();
    await new Promise((done) => setTimeout(done, 4_000));
    await route.fulfill({ response });
    arrived = true;
  });
  await page.goto("/pt/horas");
  await page.getByLabel("O que está a fazer?").fill("Fica");
  await chooseProject(page.getByRole("main"), "Tardia");
  await page.getByRole("button", { name: "Iniciar" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  expect(arrived).toBe(false);
  await expect.poll(() => arrived, { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(500);
  await expect(page.getByRole("timer")).toBeVisible();
  await page.getByRole("button", { name: "Parar" }).click();
  await expect(page.getByRole("timer")).toBeHidden();
});

test("parar um cronómetro já parado noutro sítio avisa, em vez de dizer que guardou", async ({
  page,
}, info) => {
  await signIn(page, emailOf("journey", info.project.name));
  await openTab(page, "Projetos");
  const dates = { start: daysAgo(10), end: daysAgo(-10) };
  await createProject(page, { code: "J-1", name: "Parado", price: "40", ...dates });
  await openTab(page, "Horas");
  await page.getByLabel("O que está a fazer?").fill("Dois sítios");
  await chooseProject(page.getByRole("main"), "Parado");
  await page.getByRole("button", { name: "Iniciar" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  const base = await (await page.request.get("/api/data?type=base")).json();
  const { startedAt } = base.timer as { startedAt: string };
  const elsewhere = await page.request.post("/api/command", {
    data: { command: { type: "timer.stop", startedAt, was: { startedAt } } },
    headers: { Origin: "http://localhost:3400" },
  });
  expect(await elsewhere.json()).toEqual({ ok: true });
  await page.getByRole("button", { name: "Parar" }).click();
  await toast(page, "já tinha sido parado");
  await expect(page.getByRole("timer")).toBeHidden();
});
