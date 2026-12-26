import { describe, expect, it } from "vitest";
import { searchOccurrenceProducts } from "./occurrence-product-search";
import type { ReceivingNote } from "./receiving-rules";

const notes: ReceivingNote[] = [
  { id: "n1", numero: "100", fornecedor: "Fornecedor A", peso: 10, volumes: 1, itens_xml: [
    { numero: "1", codigo: "000123", descricao: "FLOCÃO DE MILHO 10KG", quantidade: 75, unidade: "FD" },
    { numero: "2", codigo: "000456", descricao: "VINAGRE DE ÁLCOOL", quantidade: 5, unidade: "CX" },
  ] },
  { id: "n2", numero: "200", fornecedor: "Fornecedor B", peso: 20, volumes: 2, itens_xml: [
    { numero: "1", codigo: "000123", descricao: "FLOCÃO DE MILHO 10KG", quantidade: 20, unidade: "FD" },
  ] },
  { id: "n3", numero: "300", fornecedor: "Fornecedor C", peso: 0, volumes: 0, itens_xml: [] },
];

describe("Pesquisa de produtos para ocorrências", () => {
  it("encontra por código e mantém a nota de cada item", () => {
    const results = searchOccurrenceProducts(notes, "000123");
    expect(results.map(r => [r.note.numero, r.item.quantidade])).toEqual([["100", 75], ["200", 20]]);
  });

  it("encontra por nome sem diferenciar maiúsculas ou acentos", () => {
    const results = searchOccurrenceProducts(notes, "flocao");
    expect(results).toHaveLength(2);
    expect(results.every(r => r.item.descricao.includes("FLOCÃO"))).toBe(true);
  });

  it("ignora notas sem itens e não pesquisa com o campo vazio", () => {
    expect(searchOccurrenceProducts(notes, "")).toEqual([]);
    expect(searchOccurrenceProducts(notes, "produto inexistente")).toEqual([]);
  });
});
