// `pnpm testes`: runs every test and opens a visual report, with the screens of each one.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const out = path.join(tmpdir(), "timelogger-testes");
rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, "images"), { recursive: true });

type Test = {
  group: string;
  name: string;
  ok: boolean;
  skipped: boolean;
  error?: string;
  images: string[];
};
type Suite = { title: string; tests: Test[]; crashed: boolean };

const run = (command: string, env: Record<string, string> = {}) =>
  spawnSync(command, { shell: true, stdio: "inherit", env: { ...process.env, ...env } }).status ===
  0;
const read = (file: string) => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null);

function vitest(title: string, project: string): Suite {
  const file = path.join(out, `${project}.json`);
  const ok = run(
    `pnpm exec vitest run --project ${project} --reporter=default --reporter=json --outputFile.json="${file}"`,
  );
  const files = (read(file)?.testResults ?? []) as {
    assertionResults: {
      ancestorTitles: string[];
      title: string;
      status: string;
      failureMessages: string[];
    }[];
  }[];
  const tests = files.flatMap((f) =>
    f.assertionResults.map((t) => ({
      group: t.ancestorTitles.join(" › "),
      name: t.title,
      ok: t.status === "passed",
      skipped: t.status === "skipped" || t.status === "pending",
      error: t.failureMessages[0],
      images: [],
    })),
  );
  return { title, tests, crashed: !ok && tests.every((t) => t.ok) };
}

type Spec = {
  title: string;
  tests: {
    projectName: string;
    status: string;
    results: {
      error?: { message: string };
      attachments: { contentType: string; path?: string }[];
    }[];
  }[];
};
type Node = { suites?: Node[]; specs?: Spec[] };
const specs = (node: Node): Spec[] => [
  ...(node.specs ?? []),
  ...(node.suites ?? []).flatMap(specs),
];

function playwright(title: string, id: string, config: string): Suite {
  const file = path.join(out, `${id}.json`);
  const ok = run(`pnpm exec playwright test --config ${config} --trace off --reporter=list,json`, {
    PLAYWRIGHT_JSON_OUTPUT_FILE: file,
    TEST_REPORT_DIR: out,
  });
  const tests = specs(read(file) ?? {}).flatMap((spec) =>
    spec.tests.map((t, i) => {
      const last = t.results.at(-1);
      const images = (last?.attachments ?? [])
        .filter((a) => a.contentType === "image/png" && a.path && existsSync(a.path))
        .map((a, j) => {
          const name = `${id}-${spec.title.replace(/\W+/g, "-").slice(0, 40)}-${t.projectName}-${i}${j}.png`;
          cpSync(a.path!, path.join(out, "images", name));
          return `images/${name}`;
        });
      return {
        group: t.projectName,
        name: spec.title,
        ok: t.status === "expected" || t.status === "flaky",
        skipped: t.status === "skipped",
        error: last?.error?.message,
        images,
      };
    }),
  );
  return { title, tests, crashed: !ok && tests.every((t) => t.ok) };
}

const suites = [
  vitest("Regras das horas, dos períodos e do dinheiro", "unit"),
  vitest("Base de dados e separação entre pessoas", "integration"),
  playwright("Aplicação no browser", "app", "playwright.config.ts"),
  playwright("Demonstração no browser", "demo", "demo/playwright.config.ts"),
  playwright("Versão para um PC", "local", "local/playwright.config.ts"),
];
const backups = run("pnpm test:backups");
suites.push({
  title: "Cópias de segurança (em contentores; o detalhe fica no terminal)",
  tests: [
    {
      group: "",
      name: "copiar, encriptar, repor e comparar",
      ok: backups,
      skipped: false,
      images: [],
    },
  ],
  crashed: false,
});

const html = (text: string) =>
  text.replace(/\u001b\[[0-9;]*m/g, "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const all = suites.flatMap((s) => s.tests);
const failed =
  all.filter((t) => !t.ok && !t.skipped).length + suites.filter((s) => s.crashed).length;
const skipped = all.filter((t) => t.skipped).length;
const summary = `${all.filter((t) => t.ok).length} passaram, ${failed} falharam, ${skipped} saltados`;

const page = `<!doctype html><html lang="pt-PT"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Testes · timelogger</title><style>
body{font:15px/1.5 system-ui;max-width:1000px;margin:32px auto;padding:0 16px;color:#14181f;background:#f6f6f4}
h1{margin:0}h2{font-size:18px;margin:32px 0 8px}ul{list-style:none;margin:0;padding:0;background:#fff;border:1px solid #dcdcd6;border-radius:14px}
li{padding:10px 16px;border-top:1px solid #dcdcd6}li:first-child{border:0}.ok{color:#246240}.no{color:#b23a30}small{color:#5c626e}
pre{white-space:pre-wrap;background:#efefeb;padding:12px;border-radius:8px}img{max-height:420px;max-width:100%;border:1px solid #dcdcd6;border-radius:8px;margin-top:8px}
</style><h1>Testes do timelogger</h1><p class="${failed ? "no" : "ok"}"><b>${summary}</b> · ${new Date().toLocaleString("pt-PT")}</p>
${suites
  .map(
    (s) =>
      `<h2>${html(s.title)}</h2>${s.crashed ? '<p class="no">Não chegou ao fim: ver o terminal.</p>' : ""}<ul>${s.tests
        .map(
          (
            t,
          ) => `<li><span class="${t.ok ? "ok" : t.skipped ? "" : "no"}">${t.ok ? "✓" : t.skipped ? "–" : "✗"}</span> ${html(t.name)} <small>${html(t.group)}</small>
${t.error ? `<pre>${html(t.error)}</pre>` : ""}${t.images.length ? `<details><summary><small>ver o ecrã</small></summary>${t.images.map((i) => `<img loading="lazy" src="${i}" alt="">`).join("")}</details>` : ""}</li>`,
        )
        .join("")}</ul>`,
  )
  .join("")}</html>`;
const file = path.join(out, "index.html");
writeFileSync(file, page);
console.log(`\n${summary}\n${file}`);
if (!process.env.CI && !process.env.NO_OPEN) {
  const url = pathToFileURL(file).href;
  const open = { win32: `start "" "${url}"`, darwin: `open "${url}"` }[process.platform as string];
  spawnSync(open ?? `xdg-open "${url}"`, { shell: true });
}
process.exitCode = failed ? 1 : 0;
