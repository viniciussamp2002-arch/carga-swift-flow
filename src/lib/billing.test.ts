import { describe, expect, it } from "vitest";
import { chargedItemValue, cobrancaSaldo, financeStage, itemPayments, monthRange, supplierFinanceCards, type FinRow } from "./billing";
const f = (id: string, p: Partial<FinRow> = {}): FinRow => ({ id, fornecedor_id: "S", previsao: false, valor_frete: 100, calculado: true, entregue: true, fornecedor_nome: "Sup", data_entrega: "2026-11-10", ...p });
describe("billing", () => {
  it("Fugini recebida aguarda baixa; baixa confirmada passa direto para enviada", () => {
    const fugini = { fornecedor_cnpj: "00.588.458/0007-07", recebida: true };
    expect(financeStage(f("1", { ...fugini, recebida: false, entregue: false, previsao: true }), undefined, undefined)).toBeNull();
    expect(financeStage(f("1", { ...fugini, entregue: false, previsao: true }), undefined, undefined)).toBe("pendente");
    expect(financeStage(f("1", { ...fugini, previsao: true }), undefined, undefined)).toBe("pendente");
    expect(financeStage(f("1", fugini), undefined, undefined)).toBe("enviada");
    expect(financeStage(f("1", { ...fugini, calculado: false }), undefined, undefined)).toBe("enviada");
    const rows = [f("1", { ...fugini, entregue: false, previsao: true }), f("2", fugini), f("3", { ...fugini, calculado: false })];
    expect(supplierFinanceCards(rows, [], [], [], "2026-12-01", "2026-12-31")[0]).toMatchObject({ pendNotas: 1, envNotas: 2, envSaldo: 100, pendCalculo: 1 });
    const item = { cobranca_id: "c", financeiro_id: "2", nota_id: "n", valor: 100, ativo: true };
    const c = { id: "c", numero: 1, fornecedor_id: "S", fornecedor_nome: "Sup", enviada_em: "2026-12-21", valor_total: 100, situacao: "paga", paga_em: "2026-12-21" };
    expect(financeStage(rows[1]!, item, c)).toBe("paga");
    expect(supplierFinanceCards([rows[1]!], [item], [{ ...c, situacao: "enviada" }], [], "2026-12-01", "2026-12-31")[0]).toMatchObject({ envNotas: 1, envSaldo: 100 });
  });
  it("Lopes inclui apenas os serviços salvos da própria nota no envio e recebimento", () => {
    const item = { cobranca_id: "c", financeiro_id: "f", nota_id: "n", valor: 100, ativo: true };
    const c = { id: "c", numero: 1, fornecedor_id: "S", fornecedor_nome: "Lopes", enviada_em: "2026-12-18", valor_total: 170, situacao: "paga", paga_em: "2026-12-18", extras: [{ nota_id: "n", valor: 50 }, { nota_id: "n", valor: 20 }, { nota_id: "outra", valor: 80 }] };
    const pays = [{ id: "p", cobranca_id: "c", data_pagamento: "2026-12-18", valor: 170, estornado: false }];
    expect(chargedItemValue(item, c)).toBe(170);
    expect(itemPayments(item, c, pays, [])).toEqual([{ data: "2026-12-18", valor: 170 }]);
    expect(chargedItemValue(item, { ...c, extras: [] })).toBe(100);
    expect(itemPayments(item, c, pays, [{ pagamento_id: "p", cobranca_id: "c", financeiro_id: "f", valor: 40 }])).toEqual([{ data: "2026-12-18", valor: 40 }]);
  });
  it("only confirmed deliveries become pending; photo-only previews do not", () => {
    expect(financeStage(f("1"), undefined, undefined)).toBe("pendente");
    expect(financeStage(f("1", { previsao: true }), undefined, undefined)).toBeNull();
    expect(financeStage(f("1", { entregue: false }), undefined, undefined)).toBeNull();
  });
  it("partial payment keeps the bill open with the remaining balance", () => {
    const pays = [{ id: "p", cobranca_id: "c", data_pagamento: "2026-11-20", valor: 60, estornado: false }, { id: "x", cobranca_id: "c", data_pagamento: "2026-11-21", valor: 40, estornado: true }];
    expect(cobrancaSaldo({ id: "c", valor_total: 100 }, pays)).toEqual({ recebido: 60, saldo: 40 });
  });
  it("cards separate pending, sent balance and received in period; pending calculations flagged, not summed", () => {
    const rows = [f("1"), f("2", { calculado: false, valor_frete: 0 }), f("3")];
    const items = [{ cobranca_id: "c", financeiro_id: "3", nota_id: "n3", valor: 100, ativo: true }];
    const cobs = [{ id: "c", numero: 1, fornecedor_id: "S", fornecedor_nome: "Sup", enviada_em: "2026-11-15", valor_total: 100, situacao: "enviada", paga_em: null }];
    const pays = [{ id: "p", cobranca_id: "c", data_pagamento: "2026-11-20", valor: 30, estornado: false }];
    const [c] = supplierFinanceCards(rows, items, cobs, pays, "2026-11-01", "2026-11-30");
    expect(c).toMatchObject({ pendNotas: 2, pendValor: 100, pendCalculo: 1, envNotas: 1, envSaldo: 70, pagValor: 30 });
    expect(supplierFinanceCards(rows, items, cobs, pays, "2026-12-01", "2026-12-31")[0]!.pagValor).toBe(0);
  });
  it("month range", () => { expect(monthRange("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" }); });
  it("a paid document leaves only unpaid notes in sent counts while its charge is still open", () => {
    const cobs = [{ id: "c", numero: 1, fornecedor_id: "S", fornecedor_nome: "Sup", enviada_em: "2026-12-05", valor_total: 300, situacao: "enviada", paga_em: null }];
    const items = [{ cobranca_id: "c", financeiro_id: "1", nota_id: "n1", valor: 100, ativo: true, pago_individual: true, pago_em: "2026-12-16" }, { cobranca_id: "c", financeiro_id: "2", nota_id: "n2", valor: 200, ativo: true, pago_individual: false }];
    const pays = [{ id: "p", cobranca_id: "c", data_pagamento: "2026-12-16", valor: 100, estornado: false }];
    expect(financeStage(f("1"), items[0], cobs[0])).toBe("paga");
    expect(financeStage(f("2"), items[1], cobs[0])).toBe("enviada");
    expect(supplierFinanceCards([f("1"), f("2")], items, cobs, pays, "2026-12-01", "2026-12-31")[0]).toMatchObject({ envNotas: 1, envSaldo: 200, pagNotas: 1, pagValor: 100 });
  });
});
