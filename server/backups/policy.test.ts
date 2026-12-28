import { describe, expect, it } from "vitest";
import { backupKeys, daysWithBackup, expiredKeys, goodBackups, isSuspicious } from "./policy";
import { compare } from "./restore";
import { pgEnv } from "./tools";

const copy = (iso: string) => Object.values(backupKeys(new Date(iso)));

describe("regras das cópias de segurança", () => {
  it("só contam as completas: sem o resumo, a cópia não chegou ao fim", () => {
    const [dump] = copy("2026-12-12T02:00:00Z");
    const keys = [dump!, ...copy("2026-12-11T02:00:00Z"), ...copy("2026-12-13T02:00:00Z")];
    expect(goodBackups(keys).map((b) => b.at.toISOString().slice(0, 10))).toEqual([
      "2026-12-13",
      "2026-12-11",
    ]);
  });

  it("apagam-se só as que têm mais de 30 dias, e nunca ficheiros que não são cópias", () => {
    const old = copy("2026-11-12T01:59:00Z");
    const keys = [...old, ...copy("2026-11-12T02:00:00Z"), "backups/notas.txt"];
    expect(expiredKeys(keys, new Date("2026-12-12T02:00:00Z"))).toEqual(old);
  });

  it("desconfia se faltar uma conta ou mais de metade das horas", () => {
    const recent = [{ User: 3, Entry: 100 }];
    expect(isSuspicious({ User: 2, Entry: 100 }, recent)).toBe(true);
    expect(isSuspicious({ User: 3, Entry: 49 }, recent)).toBe(true);
    expect(isSuspicious({ User: 3, Entry: 50 }, recent)).toBe(false);
    expect(isSuspicious({ User: 0, Entry: 0 }, [])).toBe(false);
  });

  it("conta os dias da semana com cópia, não o número de cópias", () => {
    const keys = [...copy("2026-12-14T02:00:00Z"), ...copy("2026-12-14T09:00:00Z")];
    expect(daysWithBackup(keys, new Date("2026-12-14T10:00:00Z"))).toBe(1);
  });

  it("na reposição, uma linha a menos numa tabela aparece", () => {
    const db = { tables: { Entry: 10 }, indexes: 1, constraints: 1, migrations: ["a"] };
    expect(compare(db, db)).toEqual([]);
    expect(compare(db, { ...db, tables: { Entry: 9 } })).toEqual(["Entry: 10 → 9"]);
  });

  it("um endereço de base de dados errado não aparece no erro", () => {
    expect(() => pgEnv("postgres//user:segredo@host")).toThrow(/^The database URL is not valid.$/);
  });
});
