import { describe, expect, it } from "vitest";
import { loadProductResults, matchingProductDetails, type ProductDetails, type ProductNote } from "./load-product-search";

const item = { numero: "1", codigo: "001", descricao: "CAJUÍNA CRISTAL", unidade: "CX", quantidade: 25 };
const notes: ProductNote[] = [{ id: "a", numero: "100", itens_xml: [item] }, { id: "b", numero: "200", itens_xml: [{ ...item, quantidade: 5 }] }, { id: "c", itens_xml: [] }];
describe("Consulta de produtos da carga", () => {
  it("pesquisa código e palavras sem acentos, mantendo cada nota e quantidade", () => {
    expect(loadProductResults(notes, "001 cajuina").map(r => [r.note.numero, r.item.quantidade])).toEqual([["100", 25], ["200", 5]]);
    expect(loadProductResults(notes, "inexistente")).toEqual([]);
    expect(loadProductResults(notes, "")).toHaveLength(2);
  });
  it("não mistura preços de linhas com outro número ou código", () => {
    const details: ProductDetails = { ...item, preco: 10, total: 250, ncm: "", cfop: "", ean: "" };
    expect(matchingProductDetails([details], item)?.total).toBe(250);
    expect(matchingProductDetails([{ ...details, numero: "2" }], item)).toBeUndefined();
    expect(matchingProductDetails([{ ...details, codigo: "002" }], item)).toBeUndefined();
    expect(matchingProductDetails([details, details], item)).toBeUndefined();
  });
  it("mantém preço ausente diferente de zero", () => {
    const details: ProductDetails = { ...item, preco: null, total: 0, ncm: "", cfop: "", ean: "" };
    expect(matchingProductDetails([details], item)?.preco).toBeNull();
    expect(matchingProductDetails([details], item)?.total).toBe(0);
  });
});