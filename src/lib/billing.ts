import Decimal from "decimal.js";

/** Billing flow per supplier: delivered note → Pendentes de envio → Enviadas para cobrança → Pagas. */
export type FinRow = { id: string; fornecedor_id: string | null; previsao: boolean; valor_frete: number; calculado: boolean; entregue: boolean; fornecedor_nome: string; data_entrega: string | null };
export type Cobranca = { id: string; numero: number; fornecedor_id: string | null; fornecedor_nome: string; enviada_em: string; valor_total: number; situacao: string; paga_em: string | null };
export type Item = { cobranca_id: string; financeiro_id: string; nota_id: string; valor: number; ativo: boolean };
export type Pagamento = { id: string; cobranca_id: string; data_pagamento: string; valor: number; estornado: boolean };
export type Stage = "pendente" | "enviada" | "paga";

export const supplierKey = (r: { fornecedor_id: string | null; fornecedor_nome: string }) => r.fornecedor_id ?? `nome:${r.fornecedor_nome}`;

/** Only office-confirmed deliveries enter billing; a driver photo alone (previsao) never does. */
export function financeStage(f: FinRow, activeItem: Item | undefined, cob: Cobranca | undefined): Stage | null {
  if (activeItem && cob && cob.situacao !== "cancelada") return cob.situacao === "paga" ? "paga" : "enviada";
  if (!f.entregue || f.previsao) return null;
  return "pendente";
}

export function cobrancaSaldo(c: { id: string; valor_total: number }, pagamentos: Pagamento[]) {
  const recebido = pagamentos.filter((p) => p.cobranca_id === c.id && !p.estornado).reduce((s, p) => s.plus(p.valor), new Decimal(0));
  return { recebido: recebido.toNumber(), saldo: new Decimal(c.valor_total).minus(recebido).toNumber() };
}

export const inPeriod = (d: string | null | undefined, from: string, to: string) => !!d && (!from || d.slice(0, 10) >= from) && (!to || d.slice(0, 10) <= to);

export type SupplierFinanceCard = { key: string; nome: string; pendNotas: number; pendValor: number; pendCalculo: number; envNotas: number; envSaldo: number; pagNotas: number; pagValor: number };

export function supplierFinanceCards(rows: FinRow[], items: Item[], cobrancas: Cobranca[], pagamentos: Pagamento[], from: string, to: string): SupplierFinanceCard[] {
  const cobById = new Map(cobrancas.map((c) => [c.id, c]));
  const itemByFin = new Map(items.filter((i) => i.ativo).map((i) => [i.financeiro_id, i]));
  const cards = new Map<string, SupplierFinanceCard>();
  const card = (key: string, nome: string) => { const c = cards.get(key) ?? { key, nome, pendNotas: 0, pendValor: 0, pendCalculo: 0, envNotas: 0, envSaldo: 0, pagNotas: 0, pagValor: 0 }; cards.set(key, c); return c; };
  for (const f of rows) {
    const it = itemByFin.get(f.id);
    const st = financeStage(f, it, it ? cobById.get(it.cobranca_id) : undefined);
    if (st !== "pendente") continue;
    const c = card(supplierKey(f), f.fornecedor_nome);
    c.pendNotas++;
    if (f.calculado) c.pendValor = new Decimal(c.pendValor).plus(f.valor_frete).toNumber(); else c.pendCalculo++;
  }
  for (const cb of cobrancas) {
    if (cb.situacao === "cancelada") continue;
    const c = card(supplierKey(cb), cb.fornecedor_nome);
    const notas = items.filter((i) => i.cobranca_id === cb.id && i.ativo).length;
    if (cb.situacao === "enviada") { c.envNotas += notas; c.envSaldo = new Decimal(c.envSaldo).plus(cobrancaSaldo(cb, pagamentos).saldo).toNumber(); }
    if (cb.situacao === "paga" && inPeriod(cb.paga_em, from, to)) c.pagNotas += notas;
    const recebidoPeriodo = pagamentos.filter((p) => p.cobranca_id === cb.id && !p.estornado && inPeriod(p.data_pagamento, from, to)).reduce((s, p) => s.plus(p.valor), new Decimal(0));
    c.pagValor = new Decimal(c.pagValor).plus(recebidoPeriodo).toNumber();
  }
  return [...cards.values()].sort((a, b) => b.pendNotas + b.envNotas - (a.pendNotas + a.envNotas) || a.nome.localeCompare(b.nome, "pt-BR"));
}

export function monthRange(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, "0")}` };
}
