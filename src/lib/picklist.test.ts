import { describe, expect, it } from "vitest";
import { buildPicklist } from "./picklist";

const item = (codigo: string, descricao: string, quantidade: number, unidade = "CX", numero = "1") => ({ numero, codigo, descricao, quantidade, unidade });

describe("buildPicklist", () => {
  it("soma o mesmo código de várias notas em uma única linha", () => {
    const p = buildPicklist([
      { numero: "10", fornecedor: "F", itens_xml: [item("001", "LEITE", 10), item("002", "QUEIJO", 2.5, "KG")] },
      { numero: "11", fornecedor: "F", itens_xml: [item("001", "LEITE", 5), item("001", "LEITE", 1, "CX", "2")] },
    ]);
    expect(p.lines).toEqual([
      { codigo: "001", descricao: "LEITE", unidade: "CX", quantidade: 16, notas: 2 },
      { codigo: "002", descricao: "QUEIJO", unidade: "KG", quantidade: 2.5, notas: 1 },
    ]);
    expect(p.totals).toEqual([{ unidade: "CX", quantidade: 16 }, { unidade: "KG", quantidade: 2.5 }]);
  });
  it("não mistura unidades nem fornecedores diferentes com o mesmo código", () => {
    const p = buildPicklist([
      { numero: "1", fornecedor: "A", itens_xml: [item("7", "PRODUTO A", 1), item("7", "PRODUTO A", 3, "UN")] },
      { numero: "2", fornecedor: "B", itens_xml: [item("7", "PRODUTO B", 4)] },
    ]);
    expect(p.lines.map((l) => [l.descricao, l.unidade, l.quantidade])).toEqual([["PRODUTO A", "CX", 1], ["PRODUTO A", "UN", 3], ["PRODUTO B", "CX", 4]]);
  });
  it("soma decimais sem erro de ponto flutuante e informa notas sem produtos", () => {
    const p = buildPicklist([
      { numero: "1", fornecedor: "F", itens_xml: [item("1", "X", 0.1)] },
      { numero: "2", fornecedor: "F", itens_xml: [item("1", "X", 0.2)] },
      { numero: "3", fornecedor: "F", itens_xml: [] },
      { numero: "4", fornecedor: "F", itens_xml: null },
    ]);
    expect(p.lines[0]?.quantidade).toBe(0.3);
    expect(p.semItens).toEqual(["3", "4"]);
  });
});
