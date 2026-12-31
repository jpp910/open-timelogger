import { cpSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import {
  addHours,
  checkPhoneTabs,
  chooseProject,
  createProject,
  figure,
  openTab,
} from "../../tests/screen";
import { readActive } from "../config";
import { lockUpdate } from "../lock";
import { stepsOf } from "../program";
import { sumOf, update } from "../update";
import { test } from "./program";

const day = (ago: number) =>
  new Date(Date.now() - ago * 86_400_000).toLocaleDateString("sv", { timeZone: "Europe/Lisbon" });
const project = { code: "L-1", name: "Muro", price: "45,50", start: day(20), end: day(-10) };

test("abrir pelo atalho, registar horas, fechar, abrir outra vez e está tudo lá", async ({
  app,
  page,
}) => {
  expect(await app.launch("open")).toBe(app.url);
  await page.goto(app.url);
  await expect(page.getByText("Comece por criar um projeto")).toBeVisible();
  await openTab(page, "Projetos");
  await createProject(page, project);
  await openTab(page, "Horas");
  const hours = {
    project: "Muro",
    description: "Visita",
    day: day(1),
    start: "09:00",
    end: "10:20",
  };
  await addHours(page, hours);
  await page.getByLabel("O que está a fazer?").fill("A contar");
  await chooseProject(page.getByRole("main"), "Muro");
  await page.getByRole("button", { name: "Iniciar" }).click();
  await expect(page.getByRole("timer")).toBeVisible();

  await app.launch("stop");
  await app.launch("open");
  await page.reload();
  await expect(page.getByRole("timer")).toBeVisible();
  await expect(page.getByLabel("O que está a fazer?")).toHaveValue("A contar");
  await expect(page.getByRole("button", { name: /Visita/ })).toBeVisible();
  await page.goto(`${app.url}/#/costs?view=month&day=${day(1)}`);
  await expect(page.getByRole("main")).toContainText("60,52");
  await expect(figure(page, "Horas faturáveis")).toContainText("1h 20m");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("se o programa parar, o ecrã avisa e recupera quando ele volta", async ({ app, page }) => {
  await app.launch("open");
  await page.goto(app.url);
  await openTab(page, "Projetos");
  await createProject(page, project);
  await openTab(page, "Horas");
  await chooseProject(page.getByRole("main"), "Muro");
  await page.getByRole("button", { name: "Iniciar" }).click();
  await expect(page.getByRole("timer")).toBeVisible();

  await app.launch("stop");
  const alert = page.getByRole("alert").filter({ hasText: "O programa está parado" });
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await expect(alert).toContainText("O cronómetro continua a contar");
  await page.getByRole("button", { name: "Parar" }).click();
  await expect(page.getByText("Não foi possível confirmar").first()).toBeVisible();
  await expect(page.getByRole("timer")).toBeVisible();

  await app.launch("open");
  await expect(alert).toBeHidden({ timeout: 15_000 });
  await page.getByRole("button", { name: "Parar" }).click();
  await expect(page.getByText("Registo guardado").first()).toBeVisible();
});

test("clicar duas vezes no atalho não abre dois programas", async ({ app }) => {
  const opened = await Promise.all([app.launch("open"), app.launch("open"), app.launch("open")]);
  expect(opened).toEqual([app.url, app.url, app.url]);
  await app.launch("stop");
  await expect(fetch(`${app.url}/api/status`)).rejects.toThrow();
});

test("sem a pasta das cópias, a app funciona e avisa", async ({ app, page }) => {
  renameSync(app.nas, `${app.nas}-desligada`);
  await app.launch("open");
  await page.goto(app.url);
  await expect(page.getByRole("status")).toContainText(
    "A pasta das cópias de segurança não responde",
  );
  await expect(page.getByRole("status")).toContainText("Ainda não há nenhuma cópia");
  await openTab(page, "Projetos");
  await createProject(page, project);
});

test("com o ficheiro das horas estragado, a app explica e não mexe nele", async ({ app, page }) => {
  const file = path.join(app.data, "hours.json");
  const broken = readFileSync(file, "utf8").slice(0, -30);
  writeFileSync(file, broken);
  await app.launch("open");
  await page.goto(app.url);
  await expect(page.getByRole("alert")).toContainText("O ficheiro das horas está estragado");
  await expect(page.getByRole("button", { name: "Iniciar" })).toHaveCount(0);
  expect(readFileSync(file, "utf8")).toBe(broken);
});

test("se não abrir, o atalho mostra uma página com o motivo", async ({ app }) => {
  const config = path.join(app.data, "config.json");
  const good = readFileSync(config, "utf8");
  writeFileSync(config, "{}");
  const page = await app.launch("open");
  expect(page).toMatch(/^file:.*timelogger-problem\.html$/);
  expect(readFileSync(new URL(page), "utf8")).toContain("As suas horas não foram alteradas");
  writeFileSync(config, good);
});

test("os avisos são acessíveis e nada sai da largura do ecrã", async ({ app, page }) => {
  renameSync(app.nas, `${app.nas}-desligada`);
  await app.launch("open");
  await page.goto(app.url);
  const check = async () => {
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(wide).toBeLessThanOrEqual(0);
  };
  await expect(page.getByRole("status")).toBeVisible();
  await check();
  await app.launch("stop");
  await expect(page.getByRole("alert").first()).toBeVisible({ timeout: 15_000 });
  await check();
});

test("numa janela estreita o menu fica em baixo e não há faixa da demo", async ({ app, page }) => {
  await app.launch("open");
  await page.goto(app.url);
  await checkPhoneTabs(page);
});

/** A new version in a folder, with a change in its program. */
function build(root: string, change: (program: string) => string = (x) => x) {
  const folder = path.join(root, "built");
  cpSync(path.join(root, "versions", "v1"), folder, { recursive: true });
  const program = path.join(folder, "timelogger.mjs");
  writeFileSync(program, change(readFileSync(program, "utf8")));
  return async () => ({ version: "v2", folder });
}
/** Only when it is the real one, and not in the test with a copy of the hours. */
const serving = 'if (process.argv[2] === "serve")';

test("atualizar troca a versão, mantém as horas e a página aberta avisa", async ({ app, page }) => {
  await app.launch("open");
  await page.goto(app.url);
  await openTab(page, "Projetos");
  await createProject(page, project);
  const before = await sumOf(app.data);
  expect(await update(app.root, stepsOf(app.root, build(app.root)))).toEqual({ end: "updated" });
  expect(await sumOf(app.data)).toEqual(before);
  await expect(page.getByRole("status")).toContainText("O programa foi atualizado", {
    timeout: 15_000,
  });
  await page.getByRole("button", { name: "Recarregar" }).click();
  await expect(page.getByText("Muro").first()).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
});

const failures = {
  "não arranca": `${serving} throw new Error("x");`,
  "fica presa sem responder": `${serving} { setInterval(() => {}, 1000); await new Promise(() => {}); }`,
  "ocupa a porta e responde mal": `${serving} { const { createServer } = await import("node:http"); const { readFileSync } = await import("node:fs"); createServer((q, r) => r.end("{}")).listen(JSON.parse(readFileSync(process.argv[3] + "/data/config.json")).port, "127.0.0.1"); await new Promise(() => {}); }`,
  "não consegue abrir a página": null,
};
for (const [name, code] of Object.entries(failures)) {
  test(`se a versão nova ${name}, volta a anterior com as mesmas horas`, async ({ app }) => {
    await app.launch("open");
    const before = readFileSync(path.join(app.data, "hours.json"), "utf8");
    const built = build(app.root, (program) => (code ? `${code}\n${program}` : program));
    if (!code) rmSync(path.join(app.root, "built", "site", "assets"), { recursive: true });
    const outcome = await update(app.root, stepsOf(app.root, built, 4_000));
    expect(outcome).toMatchObject({ end: "kept", different: false, aside: null });
    expect(await readActive(app.root)).toBe("v1");
    const status = await (await fetch(`${app.url}/api/status`)).json();
    expect(status).toMatchObject({ version: "v1", problem: null });
    expect(readFileSync(path.join(app.data, "hours.json"), "utf8")).toBe(before);
  });
}

test("durante a troca de versão, o atalho não abre o programa e explica", async ({ app }) => {
  const lock = await lockUpdate(app.root);
  await lock.switching();
  const page = await app.launch("open");
  expect(readFileSync(new URL(page), "utf8")).toContain("O programa está a ser atualizado");
  await expect(fetch(`${app.url}/api/status`)).rejects.toThrow();
  await lock.release();
  expect(await app.launch("open")).toBe(app.url);
});
