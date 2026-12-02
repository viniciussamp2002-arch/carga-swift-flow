import { describe, expect, it } from "vitest";
import { groupNotasByCarga, isEmPlanejamento, sortByDataCarregamento, sortCargasFluxo, sortNotasFluxo } from "./default-order";

describe("sequências padrão", () => {
  it("Depósito: disponível, em planejamento, separação e em rota", () => {
    const rows = [
      { id: "rota", status: "em_rota" }, { id: "sep", status: "separacao" },
      { id: "plan", status: "disponivel", planejamento_id: "p1" }, { id: "disp", status: "disponivel" },
    ];
    expect(sortNotasFluxo(rows).map((r) => r.id)).toEqual(["disp", "plan", "sep", "rota"]);
    expect(isEmPlanejamento(rows[2]!)).toBe(true);
    expect(isEmPlanejamento(rows[3]!)).toBe(false);
  });
  it("Cargas montadas: separação/carregamento, em rota e finalizada", () => {
    const rows = [{ numero: 1, status: "finalizada" }, { numero: 2, status: "em_rota" }, { numero: 3, status: "carregamento" }, { numero: 4, status: "separacao" }];
    expect(sortCargasFluxo(rows).map((r) => r.numero)).toEqual([4, 3, 2, 1]);
  });
  it("Cargas de entrada: por data de carregamento, sem data no fim", () => {
    const rows = [{ id: "a", data_carregamento: "2026-11-01" }, { id: "b", data_carregamento: null }, { id: "c", data_carregamento: "2026-11-20" }];
    expect(sortByDataCarregamento(rows, "desc").map((r) => r.id)).toEqual(["c", "a", "b"]);
    expect(sortByDataCarregamento(rows, "asc").map((r) => r.id)).toEqual(["a", "c", "b"]);
  });
  it("Entregas em rota: uma linha por carga com as suas notas", () => {
    const g = groupNotasByCarga([
      { carga_id: "x", cargas: { numero: 25 }, cidade: "PICOS", peso: 10 },
      { carga_id: "y", cargas: { numero: 26 }, cidade: "TERESINA", peso: 5 },
      { carga_id: "x", cargas: { numero: 25 }, cidade: "PICOS", peso: 2.5 },
    ]);
    expect(g.map((c) => [c.numero, c.notas.length, c.peso, c.cidades])).toEqual([[26, 1, 5, ["TERESINA"]], [25, 2, 12.5, ["PICOS"]]]);
  });
});
