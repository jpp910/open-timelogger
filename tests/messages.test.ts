import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import pt from "@/messages/pt.json";

const flat = (o: object, prefix = ""): [string, string][] =>
  Object.entries(o).flatMap(([k, v]) =>
    typeof v === "string"
      ? [[prefix + k, v] as [string, string]]
      : flat(v as object, `${prefix}${k}.`),
  );
const names = (text: string) => [...text.matchAll(/\{(\w+)/g)].map((m) => m[1]).sort();

describe("textos", () => {
  it("as duas línguas têm os mesmos textos, com os mesmos valores", () => {
    const english = new Map(flat(en));
    const portuguese = flat(pt);
    expect([...english.keys()].sort()).toEqual(portuguese.map(([k]) => k).sort());
    for (const [key, text] of portuguese) {
      if (text.includes("plural")) continue;
      expect(names(english.get(key)!), key).toEqual(names(text));
    }
  });

  it("nenhum texto usa travessões", () => {
    for (const [key, text] of [...flat(pt), ...flat(en)]) expect(text, key).not.toMatch(/[—–]/);
  });
});
