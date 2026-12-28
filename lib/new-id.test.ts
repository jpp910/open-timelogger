import { afterEach, expect, it, vi } from "vitest";
import * as z from "zod";
import { newId } from "./new-id";

afterEach(() => vi.unstubAllGlobals());

it("o identificador feito no browser é válido e não se repete, também sem https", () => {
  const real = globalThis.crypto;
  for (const randomUUID of [() => real.randomUUID(), undefined]) {
    const getRandomValues = (bytes: Uint8Array<ArrayBuffer>) => real.getRandomValues(bytes);
    vi.stubGlobal("crypto", { randomUUID, getRandomValues });
    const ids = Array.from({ length: 200 }, newId);
    for (const id of ids) expect(z.uuidv4().safeParse(id).success, id).toBe(true);
    expect(new Set(ids).size).toBe(200);
  }
});
