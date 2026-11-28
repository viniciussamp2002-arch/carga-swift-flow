import { describe, expect, it } from "vitest";
import { planCityImport } from "./city-import";
describe("planCityImport", () => {
  const existing = [{ id: "1", cidade: "Parnaíba", uf: "PI", km: 340 }];
  it("updates by normalized name, inserts new, rejects invalid and duplicates, never blanks distances", () => {
    const p = planCityImport([
      { Cidade: "PARNAIBA", UF: "pi", "Distância (KM)": 338 },
      { Cidade: "Piripiri", UF: "PI", "Distância (KM)": "160,5" },
      { Cidade: "Piripiri", UF: "PI", "Distância (KM)": 160 },
      { Cidade: "Altos", UF: "PI", "Distância (KM)": "" },
      { Cidade: "X", UF: "P1", "Distância (KM)": 1 },
    ], existing);
    expect(p.atualizar).toEqual([{ id: "1", cidade: "Parnaíba", uf: "PI", km: 338, anterior: 340 }]);
    expect(p.inserir).toEqual([{ cidade: "Piripiri", uf: "PI", km: 160.5 }]);
    expect(p.invalidas.map((i) => i.linha)).toEqual([4, 5, 6]);
  });
  it("forces Teresina to zero", () => { expect(planCityImport([{ Cidade: "Teresina", UF: "PI", KM: 15 }], []).inserir[0]!.km).toBe(0); });
});
