import { describe, expect, it } from "vitest";
import { buildLines, filterRecibos, indicators, loadResults, monthlySeries, NO_FILTERS, pendencias, supplierSummary, type DashNote, type Recibo } from "./finance-dashboard";
import type { Cobranca, Item, Pagamento } from "./billing";

const note = (id: string, o: Partial<DashNote> = {}): DashNote => ({ id, nota_id: `n${id}`, numero: id, cliente: "Cliente A", cidade: "Teresina", carga_id: "c1", semDocumento: false, fornecedor_id: "f1", fornecedor_nome: "Fornecedor 1", previsao: false, valor_frete: 100, calculado: true, entregue: true, data_entrega: "2026-11-10", ...o });
const notes = [
  note("1"),                                              // delivered, not sent        -> pendente 100
  note("2", { valor_frete: 200 }),                        // sent in charge 1 (300)     -> enviada
  note("3", { valor_frete: 100 }),                        // sent in charge 1
  note("4", { entregue: false, data_entrega: null, valor_frete: 500 }), // not delivered -> previsto
  note("5", { fornecedor_id: "f2", fornecedor_nome: "Fornecedor 2", calculado: false, valor_frete: 0, carga_id: null }), // delivered, pending calc
];
const cobrancas: Cobranca[] = [{ id: "cb1", numero: 1, fornecedor_id: "f1", fornecedor_nome: "Fornecedor 1", enviada_em: "2026-11-15", valor_total: 300, situacao: "enviada", paga_em: null }];
const items: Item[] = [{ cobranca_id: "cb1", financeiro_id: "2", nota_id: "n2", valor: 200, ativo: true }, { cobranca_id: "cb1", financeiro_id: "3", nota_id: "n3", valor: 100, ativo: true }];
const pagamentos: Pagamento[] = [{ id: "p1", cobranca_id: "cb1", data_pagamento: "2026-12-02", valor: 90, estornado: false }, { id: "p2", cobranca_id: "cb1", data_pagamento: "2026-12-03", valor: 999, estornado: true }];
const recibos: Recibo[] = [
  { id: "r1", numero: 1, cliente: "Cliente A", data_descarga: "2026-11-20", valor: 80, situacao: "nao_cobrado", cobrado_em: null, recebido_em: null, cancelado: false, notas: ["n1", "n2", "n3"] },
  { id: "r2", numero: 2, cliente: "Cliente A", data_descarga: "2026-11-21", valor: 50, situacao: "recebido", cobrado_em: "2026-11-25", recebido_em: "2026-12-01", cancelado: false, notas: [] },
  { id: "r3", numero: 3, cliente: "Cliente A", data_descarga: "2026-11-21", valor: 70, situacao: "nao_cobrado", cobrado_em: null, recebido_em: null, cancelado: true, notas: [] },
];
const lines = buildLines(notes, items, cobrancas, pagamentos, NO_FILTERS);

describe("dashboard financeiro", () => {
  it("Fugini recebida sem baixa não antecipa a receber; enviada sem cálculo fica sinalizada", () => {
    const fugini = { fornecedor_cnpj: "00588458000707", recebida: true };
    const ls = buildLines([note("a", { ...fugini, entregue: false, previsao: true }), note("b", fugini), note("c", { ...fugini, calculado: false })], [], [], [], NO_FILTERS);
    expect(ls.map((l) => [l.stage, l.valor, l.aberto])).toEqual([["pendente", 0, 0], ["enviada", 100, 100], ["enviada", 0, 0]]);
    expect(indicators(ls, [], NO_FILTERS).aReceber.valor).toBe(100);
    expect(pendencias(ls, [], [], "2026-12-21").some((p) => p.grupo === "Cálculo de frete pendente" && p.nota_id === "nc")).toBe(true);
  });
  it("total a receber = pendente de envio + enviado não recebido, sem o previsto", () => {
    const k = indicators(lines, filterRecibos(recibos, notes, NO_FILTERS), NO_FILTERS);
    expect(k.pendente).toEqual({ valor: 100, qtd: 2, semCalculo: 1 });
    expect(k.enviado).toEqual({ valor: 210, qtd: 2 });
    expect(k.aReceber).toEqual({ valor: 310, qtd: 4 });
    expect(k.previsto.valor).toBe(500);
    expect(k.recebido).toEqual({ valor: 90, qtd: 2 });
  });
  it("pagamento parcial é rateado pelo valor de cada nota e estorno não conta", () => {
    expect(lines.find((l) => l.note.id === "2")!.pagamentos).toEqual([{ data: "2026-12-02", valor: 60 }]);
    expect(lines.find((l) => l.note.id === "3")!.aberto).toBe(70);
  });
  it("pagamento por CT-e não é rateado para as notas dos documentos não selecionados", () => {
    const ns = [note("a", { valor_frete: 999 }), note("b", { valor_frete: 999 })];
    const its = [{ cobranca_id: "cb1", financeiro_id: "a", nota_id: "na", valor: 100, ativo: true, pago_individual: true }, { cobranca_id: "cb1", financeiro_id: "b", nota_id: "nb", valor: 100, ativo: true, pago_individual: false }];
    const cbs = [{ ...cobrancas[0]!, valor_total: 200 }];
    const ps = [{ id: "p", cobranca_id: "cb1", data_pagamento: "2026-12-16", valor: 100, estornado: false }];
    const alloc = [{ pagamento_id: "p", cobranca_id: "cb1", financeiro_id: "a", valor: 100 }];
    const ls = buildLines(ns, its, cbs, ps, NO_FILTERS, alloc);
    expect(ls.map((l) => [l.valor, l.aberto, l.recebidoPeriodo, l.pagamentos.length])).toEqual([[100, 0, 100, 1], [100, 100, 0, 0]]);
    expect(indicators(ls, [], NO_FILTERS).enviado.valor).toBe(100);
    expect(buildLines(ns, its.map((i) => ({ ...i, pago_individual: false })), cbs, [{ ...ps[0]!, estornado: true }], NO_FILTERS, alloc).map((l) => l.aberto)).toEqual([100, 100]);
    expect(buildLines(ns, its, cbs, ps, { ...NO_FILTERS, de: "2026-11-01", ate: "2026-11-30" }, alloc).map((l) => l.recebidoPeriodo)).toEqual([0, 0]);
  });
  it("recebido segue o período; saldos não", () => {
    const f = { ...NO_FILTERS, de: "2026-11-01", ate: "2026-11-30" };
    const k = indicators(buildLines(notes, items, cobrancas, pagamentos, f), filterRecibos(recibos, notes, f), f);
    expect(k.recebido.valor).toBe(0);
    expect(k.aReceber.valor).toBe(310);
    expect(k.reciboRecebido.valor).toBe(0);
  });
  it("recibo com várias notas tem um único valor e cancelado não entra", () => {
    const k = indicators(lines, filterRecibos(recibos, notes, NO_FILTERS), NO_FILTERS);
    expect(k.reciboNaoCobrado).toEqual({ valor: 80, qtd: 1 });
    expect(k.reciboRecebido).toEqual({ valor: 50, qtd: 1 });
  });
  it("resumo por fornecedor fecha com o total geral", () => {
    const s = supplierSummary(lines);
    expect(s.rows.reduce((t, r) => t + r.saldo, 0)).toBe(s.total.saldo);
    expect(s.total).toMatchObject({ pendNotas: 2, pendValor: 100, enviado: 210, saldo: 310, previsto: 500, recebido: 90 });
  });
  it("filtro por fornecedor limita notas e recibos", () => {
    const f = { ...NO_FILTERS, fornecedor: "f2" };
    expect(buildLines(notes, items, cobrancas, pagamentos, f)).toHaveLength(1);
    expect(filterRecibos(recibos, notes, f)).toHaveLength(0);
  });
  it("resultado por carga: despesa única do mapa e parcial quando falta lançamento", () => {
    const loads = [{ id: "c1", numero: 7, motorista: "João", veiculo: "ABC1D23", data: "2026-11-10", registro: { total_descarga: 120, valor_combustivel: 300 } }];
    const [r] = loadResults(loads, lines, NO_FILTERS);
    expect(r).toMatchObject({ previsto: 900, concluido: 400, despesas: 420, resultadoPrevisto: 480, resultadoApurado: -20, parcial: true, diarias: null });
    const [full] = loadResults([{ ...loads[0]!, registro: { total_descarga: 120, valor_combustivel: 300, diarias: 0 } }], lines, NO_FILTERS);
    expect(full!.parcial).toBe(false);
    const m = monthlySeries(lines, [r!], NO_FILTERS, 3, "2026-12-07");
    expect(m.map((p) => p.mes)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(m[1]).toMatchObject({ gerado: 400, despesas: 420 });
    expect(m[2]!.recebido).toBe(90);
  });
  it("pendências mostram dias na situação, sem classificar vencimento", () => {
    const p = pendencias(lines, filterRecibos(recibos, notes, NO_FILTERS), [], "2026-12-07");
    expect(p.find((x) => x.referencia === "NF 1")).toMatchObject({ grupo: "Entregue, não enviada para cobrança", dias: 27, valor: 100 });
    expect(p.filter((x) => x.grupo === "Cálculo de frete pendente")).toHaveLength(1);
    expect(p.find((x) => x.grupo === "Recibo de descarga não cobrado")).toMatchObject({ dias: 17, valor: 80 });
    expect(p.some((x) => "vencida" in x)).toBe(false);
  });
});
