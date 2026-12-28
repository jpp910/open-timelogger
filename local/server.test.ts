import { request } from "node:http";
import { connect } from "node:net";
import { networkInterfaces } from "node:os";
import { readFile, writeFile } from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startBackups } from "./backup";
import { startServer } from "./server";
import { toText } from "./state-file";
import { place, project } from "./test-helpers";

const closing: (() => unknown)[] = [];
afterEach(() => Promise.all(closing.splice(0).map((close) => close())));
vi.spyOn(console, "error").mockImplementation(() => undefined);

async function open() {
  const p = await place();
  const backups = startBackups({ store: p.store, dataFolder: p.data, folder: p.nas });
  const site = new Map([["/index.html", { type: "text/html", body: Buffer.from("página") }]]);
  const server = await startServer({ port: 0, store: p.store, backups, site, version: "t" });
  closing.push(server.stop);
  const port = Number(new URL(server.url).port);
  const ask = (
    method: string,
    path: string,
    headers: Record<string, string> = {},
    body?: string,
    host = "127.0.0.1",
  ) =>
    new Promise<{ status: number; text: string; headers: NodeJS.Dict<string | string[]> }>(
      (done, fail) => {
        const sent = request({ host, port, method, path, headers }, (response) => {
          let text = "";
          response.on("data", (part) => (text += part));
          response.on("end", () =>
            done({ status: response.statusCode!, text, headers: response.headers }),
          );
        });
        sent.on("error", fail);
        sent.end(body);
      },
    );
  const command = JSON.stringify({ command: project("A") });
  return { ...p, server, port, ask, command, own: { Origin: server.url } };
}

describe("o servidor deste PC", () => {
  it("a página da app lê e grava", async () => {
    const { ask, command, own } = await open();
    expect((await ask("GET", "/")).text).toBe("página");
    expect(JSON.parse((await ask("POST", "/api/command", own, command)).text)).toEqual({
      ok: true,
    });
    const base = JSON.parse((await ask("GET", "/api/data?type=base")).text);
    expect(base.projects).toHaveLength(1);
  });

  it("outro site aberto no browser não lê nem altera horas", async () => {
    const { ask, command, store, port } = await open();
    const other = "https://outro.example";
    const status = async (...args: Parameters<typeof ask>) => (await ask(...args)).status;
    expect(await status("POST", "/api/command", {}, command)).toBe(403);
    expect(await status("POST", "/api/command", { Origin: other }, command)).toBe(403);
    expect(await status("POST", "/api/command", { Origin: "null" }, command)).toBe(403);
    expect(await status("POST", "/api/stop", { Origin: other })).toBe(403);
    // A name of another site that was made to point to this computer.
    for (const path of ["/", "/api/data?type=base", "/api/status"]) {
      expect(await status("GET", path, { Host: `outro.example:${port}` })).toBe(403);
    }
    const cross = { "Sec-Fetch-Site": "cross-site" };
    const read = await ask("GET", "/api/data?type=base", cross);
    expect(read.status).toBe(403);
    expect(read.headers["access-control-allow-origin"]).toBeUndefined();
    expect((await store.read()).state.projects).toEqual([]);
  });

  it("não aceita ligações de outro aparelho", async ({ skip }) => {
    const { ask, port } = await open();
    const address = Object.values(networkInterfaces())
      .flat()
      .find((a) => a?.family === "IPv4" && !a.internal)?.address;
    // Without a network there is nothing to try: the test counts as skipped, not as passed.
    if (!address) return skip();
    const host = { Host: `127.0.0.1:${port}` };
    await expect(ask("GET", "/api/status", host, undefined, address)).rejects.toThrow();
  });

  it("com o relógio do PC atrasado em relação às últimas horas, avisa", async () => {
    const { ask, store, file } = await open();
    const behind = async () => JSON.parse((await ask("GET", "/api/status")).text).clockBehind;
    expect(await behind()).toBe(false);
    const { state } = await store.read();
    await writeFile(file, toText(state, new Date(Date.now() + 3_600_000).toISOString()));
    expect(await behind()).toBe(true);
    // Saving with the clock still wrong does not hide it.
    await store.run(project("B"));
    expect(await behind()).toBe(true);
  });

  it("se não conseguir gravar, não diz que gravou, e o estado explica porquê", async () => {
    const { ask, command, own, file } = await open();
    await writeFile(file, "estragado");
    const answer = await ask("POST", "/api/command", own, command);
    expect(answer.status).toBe(500);
    expect(answer.text).toBe("");
    expect(JSON.parse((await ask("GET", "/api/status")).text).problem).toBe("damaged");
    expect(await readFile(file, "utf8")).toBe("estragado");
  });

  it("recusa pedidos mal feitos, grandes demais ou sem dizer como estava a linha", async () => {
    const { ask, own } = await open();
    const status = async (value: unknown) =>
      (await ask("POST", "/api/command", own, JSON.stringify(value))).status;
    expect(await status({ command: { type: "entry.delete", id: "x" } })).toBe(400);
    expect(await status({ command: { type: "tudo" } })).toBe(400);
    expect(await status({ command: "x".repeat(1_100_000) })).toBe(400);
    expect((await ask("GET", "/../package.json")).status).toBe(404);
    expect((await ask("GET", "/api/data?type=summary&projectId=x")).status).toBe(404);
  });

  it("depois de um pedido grande demais, a mesma ligação continua a responder", async () => {
    const { port } = await open();
    const [host, size] = [`Host: 127.0.0.1:${port}`, 3_000_000];
    const socket = connect(port, "127.0.0.1");
    let text = "";
    socket.on("data", (part) => (text += part));
    const origin = `Origin: http://127.0.0.1:${port}`;
    socket.write(
      `POST /api/command HTTP/1.1\r\n${host}\r\n${origin}\r\nContent-Length: ${size}\r\n\r\n`,
    );
    socket.write("x".repeat(size));
    socket.write(`GET /api/status HTTP/1.1\r\n${host}\r\n\r\n`);
    await vi.waitFor(() => expect(text.match(/HTTP\/1.1 \d+/g)).toHaveLength(2), 3_000);
    expect(text.match(/HTTP\/1.1 \d+/g)).toEqual(["HTTP/1.1 400", "HTTP/1.1 200"]);
    socket.destroy();
  });

  it("um segundo programa não arranca ao lado do primeiro", async () => {
    const { port, store, data } = await open();
    const backups = startBackups({ store, dataFolder: data, folder: null });
    const second = startServer({ port, store, backups, site: new Map(), version: "t" });
    await expect(second).rejects.toMatchObject({ code: "EADDRINUSE" });
  });
});
