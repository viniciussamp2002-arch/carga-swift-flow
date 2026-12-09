import { describe, expect, it } from "vitest";
import { buildLayout, kmRodado, layoutRows, mergeGroups, moveGroup, splitGroup, unloadingTotal } from "./load-layout";
const notes = [
  { id: "a", numero: "1", cliente: "X", cnpj_destinatario: "11", cidade: "Campo Maior", uf: "PI", fornecedor: "F1", peso: 10, volumes: 2 },
  { id: "b", numero: "2", cliente: "X", cnpj_destinatario: "11", cidade: "Campo Maior", uf: "PI", fornecedor: "F2", peso: 5, volumes: 3 },
  { id: "c", numero: "3", cliente: "Y", cnpj_destinatario: "22", cidade: "Piripiri", uf: "PI", fornecedor: "F1", peso: 1, volumes: 1 },
];
describe("load layout", () => {
  it("removes a selected note from a saved group without losing the remaining notes or their sequence", () => {
    const saved = [{ id: "g", descricao: "Grupo manual", notas: ["a", "b"], valor_unit: 2 }, { id: "c", descricao: "Última parada", notas: ["c"] }];
    const remaining = notes.filter(n => n.id !== "a");
    const layout = buildLayout("personalizado", remaining, saved);
    expect(layout.map(g => g.notas)).toEqual([["b"], ["c"]]);
    expect(layout[0]).toMatchObject({ descricao: "Grupo manual", valor_unit: 2 });
    expect(layoutRows(layout, remaining).reduce((total, row) => total + row.peso, 0)).toBe(6);
  });
  it("client mode joins same client and sums without duplicating", () => {
    const rows = layoutRows(buildLayout("cliente", notes, []), notes);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ peso: 15, volumes: 5, fornecedor: "Diversos" });
    expect(rows.reduce((s, r) => s + r.peso, 0)).toBe(16);
  });
  it("custom groups keep saved order, drop removed notes and append new ones once", () => {
    const saved = [{ id: "g", descricao: "Romaneio 0058", notas: ["c", "a", "zz"] }];
    const l = buildLayout("personalizado", notes, saved);
    expect(l.map((g) => g.notas)).toEqual([["c", "a"], ["b"]]);
    expect(l[0]!.descricao).toBe("Romaneio 0058");
  });
  it("merge, split and move keep every note exactly once", () => {
    let l = buildLayout("individual", notes, []);
    l = mergeGroups(l, [l[0]!.id, l[2]!.id], "Grupo");
    expect(l.flatMap((g) => g.notas).sort()).toEqual(["a", "b", "c"]);
    l = moveGroup(l, 1, 0);
    expect(l[0]!.notas).toEqual(["b"]);
    l = splitGroup(l, l[1]!.id, notes);
    expect(l.map((g) => g.notas)).toEqual([["b"], ["a"], ["c"]]);
  });
  it("respects saved sequence in individual mode", () => {
    expect(buildLayout("individual", notes, [{ id: "x", descricao: "", notas: ["c", "b", "a"] }]).map((g) => g.notas[0])).toEqual(["c", "b", "a"]);
  });
  it("dragging a line to another position preserves its notes and restores that sequence", () => {
    const initial = buildLayout("individual", notes, []);
    const moved = moveGroup(initial, 0, 2);
    expect(moved.map((g) => g.notas)).toEqual([["b"], ["c"], ["a"]]);
    expect(initial.map((g) => g.notas)).toEqual([["a"], ["b"], ["c"]]);
    expect(buildLayout("individual", notes, moved).map((g) => g.notas)).toEqual([["b"], ["c"], ["a"]]);
  });
  it("labels each line with city first, then client, then the notes", () => {
    const rows = layoutRows(buildLayout("cliente", notes, []), notes);
    expect(rows[0]!.destino).toBe("Campo Maior/PI — X — 2 NFs (1, 2)");
    const l = buildLayout("personalizado", notes, [{ id: "n:a", descricao: "X — Campo Maior/PI", notas: ["a"] }, { id: "g", descricao: "Romaneio 0058", notas: ["b", "c"] }]);
    expect(l.map((g) => g.descricao)).toEqual(["Campo Maior/PI — X", "Romaneio 0058"]);
  });
  it("unloading total is volumes × unit value; km rodado is final minus initial", () => {
    expect(unloadingTotal([{ volumes: 10, valor_unit: 0.35 }, { volumes: 3, valor_unit: null }])).toBe(3.5);
    expect(kmRodado(1000, 1250)).toBe(250);
    expect(kmRodado(1250, 1000)).toBeNull();
  });
});
