import Decimal from "decimal.js";
import type { PaymentAllocation } from "./billing-documents";

/** Billing flow per supplier: delivered note → Pendentes de envio → Enviadas para cobrança → Pagas. */
export type FinRow = { id: string; fornecedor_id: string | null; previsao: boolean; valor_frete: number; calculado: boolean; entregue: boolean; fornecedor_nome: string; data_entrega: string | null; fornecedor_cnpj?: string | null; recebida?: boolean };
export type Cobranca = { id: string; numero: number; fornecedor_id: string | null; fornecedor_nome: string; enviada_em: string; valor_total: number; situacao: string; paga_em: string | null; titulo?: string | null; boleto_numero?: string | null; boleto_vencimento?: string | null; extras?: unknown };
export type Item = { cobranca_id: string; financeiro_id: string; nota_id: string; valor: number; ativo: boolean; pago_individual?: boolean; pago_em?: string | null };
export type Pagamento = { id: string; cobranca_id: string; data_pagamento: string; valor: number; estornado: boolean };
export type Stage = "pendente" | "enviada" | "paga";

export const supplierKey = (r: { fornecedor_id: string | null; fornecedor_nome: string }) => r.fornecedor_id ?? `nome:${r.fornecedor_nome}`;

export const isFuginiSupplier = (cnpj: string | null | undefined) => (cnpj ?? "").replace(/\D/g, "").startsWith("00588458");

/** Fugini queues start at receipt; only confirmed deliveries are sent. Other suppliers retain their flow. */
export function financeStage(f: FinRow, activeItem: Item | undefined, cob: Cobranca | undefined): Stage | null {
  if (activeItem && cob && cob.situacao !== "cancelada") return activeItem.pago_individual === true || cob.situacao === "paga" ? "paga" : "enviada";
  if (isFuginiSupplier(f.fornecedor_cnpj)) {
    if (!f.recebida) return null;
    return f.entregue && !f.previsao ? "enviada" : "pendente";
  }
  if (!f.entregue || f.previsao) return null;
  return "pendente";
}

export function cobrancaSaldo(c: { id: string; valor_total: number }, pagamentos: Pagamento[]) {
  const recebido = pagamentos.filter((p) => p.cobranca_id === c.id && !p.estornado).reduce((s, p) => s.plus(p.valor), new Decimal(0));
  return { recebido: recebido.toNumber(), saldo: new Decimal(c.valor_total).minus(recebido).toNumber() };
}

/** Exact per-note movements for document payments; retain proportional legacy handling only for unallocated payments. */
export function chargedItemValue(item: Item, c: Cobranca): number {
  const extras: unknown[] = Array.isArray(c.extras) ? c.extras : [];
  return extras.reduce<Decimal>((s, e) => {
    if (!e || typeof e !== "object" || !("nota_id" in e) || e.nota_id !== item.nota_id || !("valor" in e)) return s;
    const valor = Number(e.valor);
    return Number.isFinite(valor) && valor >= 0 ? s.plus(valor) : s;
  }, new Decimal(item.valor)).toDecimalPlaces(2).toNumber();
}

export function itemPayments(item: Item, c: Cobranca, pagamentos: Pagamento[], allocations: PaymentAllocation[]) {
  return pagamentos.filter((p) => p.cobranca_id === c.id && !p.estornado).flatMap((p) => {
    const linked = allocations.filter((a) => a.pagamento_id === p.id && a.cobranca_id === c.id);
    const valor = linked.length ? linked.filter((a) => a.financeiro_id === item.financeiro_id).reduce((s, a) => s.plus(a.valor), new Decimal(0)) : Number(c.valor_total) > 0 ? new Decimal(p.valor).times(chargedItemValue(item, c)).div(c.valor_total) : new Decimal(0);
    return valor.greaterThan(0) ? [{ data: p.data_pagamento, valor: valor.toDecimalPlaces(2).toNumber() }] : [];
  });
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
    if (st === "enviada" && !it) {
      const c = card(supplierKey(f), f.fornecedor_nome);
      c.envNotas++;
      if (f.calculado) c.envSaldo = new Decimal(c.envSaldo).plus(f.valor_frete).toNumber(); else c.pendCalculo++;
      continue;
    }
    if (st !== "pendente") continue;
    const c = card(supplierKey(f), f.fornecedor_nome);
    c.pendNotas++;
    if (f.calculado) c.pendValor = new Decimal(c.pendValor).plus(f.valor_frete).toNumber(); else c.pendCalculo++;
  }
  for (const cb of cobrancas) {
    if (cb.situacao === "cancelada") continue;
    const c = card(supplierKey(cb), cb.fornecedor_nome);
    const chargeItems = items.filter((i) => i.cobranca_id === cb.id && i.ativo);
    if (cb.situacao === "enviada") { c.envNotas += chargeItems.filter((i) => i.pago_individual !== true).length; c.envSaldo = new Decimal(c.envSaldo).plus(cobrancaSaldo(cb, pagamentos).saldo).toNumber(); }
    c.pagNotas += chargeItems.filter((i) => (i.pago_individual === true || cb.situacao === "paga") && inPeriod(i.pago_em ?? cb.paga_em, from, to)).length;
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
