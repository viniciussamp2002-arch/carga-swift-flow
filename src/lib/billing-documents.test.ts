import { describe, expect, it } from "vitest";
import { isPiracanjuba, sentDocuments, type SentItem } from "./billing-documents";
const charges = [{ id: "c", numero: 5, titulo: "T-50", fornecedor_id: "s", fornecedor_nome: "Pira", enviada_em: "2026-12-05", valor_total: 300, situacao: "enviada", paga_em: null }];
const item = (id: string, doc: string, valor: number): SentItem => ({ cobranca_id: "c", financeiro_id: id, nota_id: id, valor, ativo: true, documento_tipo: "cte", documento_numero: doc });
describe("Piracanjuba sent documents", () => {
  it.each(["02089969000530", "02.089.969/0005-30", "02089969001340", "02.089.969/0013-40"])("enables document payments and titled sends for %s", (cnpj) => {
    expect(isPiracanjuba(cnpj)).toBe(true);
  });
  it.each([null, undefined, "", "02089969000106", "12345678000100"])("keeps other suppliers outside document payments: %s", (cnpj) => {
    expect(isPiracanjuba(cnpj)).toBe(false);
  });
  it("puts multiple notes of one CT-e in a single line without grouping other CT-es by load", () => {
    const lines = sentDocuments(charges, [item("a", "10", 50), item("b", "10", 50), item("c", "11", 200)], [], []);
    expect(lines.map((l) => [l.documento, l.valor, l.items.length])).toEqual([["10", 100, 2], ["11", 200, 1]]);
  });
  it("paying one CT-e leaves the other pending in the same charge", () => {
    const pays = [{ id: "p", cobranca_id: "c", data_pagamento: "2026-12-16", valor: 100, estornado: false }];
    const allocations = [{ pagamento_id: "p", cobranca_id: "c", financeiro_id: "a", valor: 100 }];
    const lines = sentDocuments(charges, [item("a", "10", 100), item("b", "11", 200)], pays, allocations);
    expect(lines.map((l) => l.saldo)).toEqual([0, 200]);
    expect(sentDocuments(charges, [item("a", "10", 100)], [{ ...pays[0]!, estornado: true }], allocations)[0]!.saldo).toBe(100);
  });
  it("never spreads an old partial payment over arbitrary CT-es", () => {
    const [line] = sentDocuments(charges, [item("a", "10", 100)], [{ id: "old", cobranca_id: "c", data_pagamento: "2026-12-16", valor: 40, estornado: false }], []);
    expect(line).toMatchObject({ antigo: true, recebido: 0, saldo: 100 });
  });
  it("does not join identical CT-e numbers from distinct sends and excludes cancelled items", () => {
    const lines = sentDocuments([...charges, { ...charges[0]!, id: "d" }], [item("a", "10", 100), { ...item("b", "10", 200), cobranca_id: "d" }, { ...item("x", "11", 100), ativo: false }], [], []);
    expect(lines).toHaveLength(2);
  });
});