import { describe, expect, it } from "vitest";
import { canPlanNotes, cityKey, loadCities, moveCity, nextPlanNumber, orderedCities, planLayout, planTotals, planTree, splitRomaneios, withWholeRomaneios, type PlanNote } from "./planning";

const n = (id: string, cidade: string, cnpj: string, extra: Partial<PlanNote> = {}): PlanNote =>
  ({ id, numero: id, cliente: `Cliente ${cnpj}`, cnpj_destinatario: cnpj, fornecedor: "F", cidade, uf: "PI", peso: 100, volumes: 2, ...extra });
const notes = [n("1", "Altos", "11"), n("2", "Altos", "11"), n("3", "Campo Maior", "22"), n("4", "Castelo do Piauí", "33")];

describe("planejamento de cargas", () => {
  it("soma cada nota uma única vez", () => {
    expect(planTotals(notes)).toEqual({ notas: 4, clientes: 3, cidades: ["ALTOS/PI", "CAMPO MAIOR/PI", "CASTELO DO PIAUÍ/PI"], peso: 400, volumes: 8 });
  });
  it("mantém a sequência salva e coloca cidades novas no fim", () => {
    expect(orderedCities(notes, ["CAMPO MAIOR/PI", "PIRIPIRI/PI"])).toEqual(["CAMPO MAIOR/PI", "ALTOS/PI", "CASTELO DO PIAUÍ/PI"]);
    expect(moveCity(["A", "B", "C"], 2, 0)).toEqual(["C", "A", "B"]);
  });
  it("agrupa por cidade e cliente com subtotais", () => {
    const t = planTree(notes, []);
    expect(t[0]).toMatchObject({ key: "ALTOS/PI", notas: 2, peso: 200, volumes: 4 });
    expect(t[0]!.clientes[0]!.notas.map((x) => x.id)).toEqual(["1", "2"]);
  });
  it("uma cidade por linha: mesmo cliente em cidades diferentes não se junta", () => {
    const t = planTree([n("1", "Altos", "11"), n("2", "Piripiri", "11")], []);
    expect(t.map((c) => c.key)).toEqual(["ALTOS/PI", "PIRIPIRI/PI"]);
    expect(cityKey({ cidade: " altos ", uf: "pi" })).toBe("ALTOS/PI");
  });
  it("não divide romaneio em silêncio ao transferir uma cidade", () => {
    const src = [n("1", "Altos", "11", { romaneio_id: "r1" }), n("2", "Piripiri", "22", { romaneio_id: "r1" }), n("3", "Altos", "33")];
    expect(splitRomaneios(src, ["1", "3"])).toEqual(["r1"]);
    expect(splitRomaneios(src, ["1", "2"])).toEqual([]);
    expect(withWholeRomaneios(src, ["1", "3"]).sort()).toEqual(["1", "2", "3"]);
  });
  it("gera o mapa com o romaneio em uma única linha e as notas individualizadas", () => {
    const src = [n("1", "Altos", "11", { romaneio_id: "r1", romaneio: { numero: "00582" } }), n("2", "Piripiri", "22", { romaneio_id: "r1", romaneio: { numero: "00582" } }), n("3", "Altos", "33")];
    const l = planLayout(src, ["PIRIPIRI/PI", "ALTOS/PI"]);
    expect(l.map((g) => g.id)).toEqual(["r:r1", "p:ALTOS/PI:33"]);
    expect(l[0]).toMatchObject({ descricao: "Romaneio 00582 — Rancheiro — 2 cidades", notas: ["1", "2"] });
    expect(l.flatMap((g) => g.notas).sort()).toEqual(["1", "2", "3"]);
  });
  it("sugere o próximo número e só planeja notas livres", () => {
    expect(nextPlanNumber(["001", "007", "abc"])).toBe("008");
    expect(nextPlanNumber([])).toBe("001");
    expect(canPlanNotes([{ status: "disponivel", carga_id: null }])).toBe(true);
    expect(canPlanNotes([{ status: "separacao", carga_id: "c" }])).toBe(false);
    expect(canPlanNotes([{ status: "disponivel", carga_id: null, recebida: false }])).toBe(false);
    expect(canPlanNotes([])).toBe(false);
  });

  it("lists a load's cities in the saved map order, then the ones not on the map", () => {
    const notes = [{ id: "a", numero: "1", cidade: "Brejo", uf: "MA" }, { id: "b", numero: "2", cidade: "Piripiri", uf: "PI" }, { id: "c", numero: "3", cidade: "Altos", uf: "PI" }, { id: "d", numero: "4", cidade: "brejo", uf: "ma" }];
    expect(loadCities(notes, [{ notas: ["b"] }, { notas: ["a", "gone"] }])).toEqual(["PIRIPIRI/PI", "BREJO/MA", "ALTOS/PI"]);
    expect(loadCities(notes, null)).toEqual(["ALTOS/PI", "BREJO/MA", "PIRIPIRI/PI"]);
  });
});
