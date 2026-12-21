import Decimal from "decimal.js";
import { chargedItemValue, cobrancaSaldo, financeStage, inPeriod, itemPayments, supplierKey, type Cobranca, type FinRow, type Item, type Pagamento } from "./billing";
import type { PaymentAllocation } from "./billing-documents";

/**
 * Management view over the SAME records the Financeiro screen uses (financeiro, cobranças, payments,
 * client unloading receipts, load maps). Nothing here creates or changes a financial record.
 * Balances are "as of now"; only movements (received, generated, expenses) follow the period.
 */
export type DashNote = FinRow & { nota_id: string; numero: string; cliente: string; cidade: string; carga_id: string | null; semDocumento: boolean };
export type DashStage = "pendente" | "enviada" | "paga" | "previsto";
export type DashFilters = { de: string; ate: string; fornecedor: string; cliente: string; cidade: string; carga: string; situacao: string };
export const NO_FILTERS: DashFilters = { de: "", ate: "", fornecedor: "", cliente: "", cidade: "", carga: "", situacao: "" };
export type DashLine = {
  note: DashNote; stage: DashStage; cobranca: Cobranca | null;
  /** Freight of the note: the charged amount once sent, otherwise the current calculated value (0 while pending calculation). */
  valor: number;
  /** Still unpaid part of a sent charge that belongs to this note. */
  aberto: number;
  /** Payments of the charge allocated to this note in proportion to its amount. */
  pagamentos: { data: string; valor: number }[];
  recebidoPeriodo: number;
};
export type Recibo = { id: string; numero: number; cliente: string; data_descarga: string; valor: number; situacao: string; cobrado_em: string | null; recebido_em: string | null; cancelado: boolean; notas: string[] };
export type LoadRow = { id: string; numero: number; motorista: string; veiculo: string; data: string | null; registro: Record<string, unknown> | null };

const D = (n: number | string | null | undefined) => new Decimal(n || 0);
const sum = <T,>(rows: T[], fn: (r: T) => number) => rows.reduce((s, r) => s.plus(fn(r)), new Decimal(0)).toDecimalPlaces(2).toNumber();
const noteMatches = (n: DashNote, f: DashFilters) =>
  (!f.fornecedor || supplierKey(n) === f.fornecedor) && (!f.cliente || n.cliente === f.cliente) && (!f.cidade || n.cidade === f.cidade) && (!f.carga || n.carga_id === f.carga);

export function buildLines(notes: DashNote[], items: Item[], cobrancas: Cobranca[], pagamentos: Pagamento[], f: DashFilters, allocations: PaymentAllocation[] = []): DashLine[] {
  const cobById = new Map(cobrancas.map((c) => [c.id, c]));
  const itemByFin = new Map(items.filter((i) => i.ativo).map((i) => [i.financeiro_id, i]));
  const out: DashLine[] = [];
  for (const note of notes) {
    if (!noteMatches(note, f)) continue;
    const it = itemByFin.get(note.id);
    const cob = it ? cobById.get(it.cobranca_id) : undefined;
    const stage: DashStage = financeStage(note, it, cob) ?? "previsto";
    if (f.situacao && f.situacao !== stage) continue;
    const charged = !!it && !!cob && stage !== "pendente" && stage !== "previsto";
    const valor = charged ? chargedItemValue(it, cob) : note.calculado && (note.entregue || stage === "previsto") ? note.valor_frete : 0;
    const share = charged && Number(cob.valor_total) > 0 ? D(valor).div(cob.valor_total) : new Decimal(0);
    const pays = charged ? itemPayments(it, cob, pagamentos, allocations) : [];
    const exact = charged && allocations.some((a) => a.cobranca_id === cob.id);
    const aberto = charged && stage === "enviada" ? exact ? D(valor).minus(sum(pays, (p) => p.valor)).toDecimalPlaces(2).toNumber() : D(cobrancaSaldo(cob, pagamentos).saldo).times(share).toDecimalPlaces(2).toNumber() : stage === "enviada" ? valor : 0;
    const recebidoPeriodo = sum(pays.filter((p) => (!f.de && !f.ate) || inPeriod(p.data, f.de, f.ate)), (p) => p.valor);
    out.push({ note, stage, cobranca: cob ?? null, valor, aberto, pagamentos: pays, recebidoPeriodo });
  }
  return out;
}

export function filterRecibos(recibos: Recibo[], notes: DashNote[], f: DashFilters): Recibo[] {
  const active = !!(f.fornecedor || f.cliente || f.cidade || f.carga);
  const byNota = new Map(notes.map((n) => [n.nota_id, n]));
  return recibos.filter((r) => !r.cancelado && (!active || r.notas.some((id) => { const n = byNota.get(id); return !!n && noteMatches(n, f); })));
}

type Kpi = { valor: number; qtd: number };
export type Indicators = { pendente: Kpi & { semCalculo: number }; enviado: Kpi; recebido: Kpi; aReceber: Kpi; previsto: Kpi & { semCalculo: number }; reciboNaoCobrado: Kpi; reciboCobrado: Kpi; reciboRecebido: Kpi };

export function indicators(lines: DashLine[], recibos: Recibo[], f: DashFilters): Indicators {
  const of = (s: DashStage) => lines.filter((l) => l.stage === s);
  const pend = of("pendente"), env = of("enviada"), prev = of("previsto");
  const rec = lines.filter((l) => l.recebidoPeriodo > 0);
  const pendente = { valor: sum(pend, (l) => l.valor), qtd: pend.length, semCalculo: pend.filter((l) => !l.note.calculado).length };
  const enviado = { valor: sum(env, (l) => l.aberto), qtd: env.length };
  const inP = (d: string | null) => (!f.de && !f.ate) || inPeriod(d, f.de, f.ate);
  const rn = recibos.filter((r) => r.situacao === "nao_cobrado"), rc = recibos.filter((r) => r.situacao === "cobrado"), rr = recibos.filter((r) => r.situacao === "recebido" && inP(r.recebido_em));
  return {
    pendente, enviado,
    recebido: { valor: sum(rec, (l) => l.recebidoPeriodo), qtd: rec.length },
    // Forecast freight of notes not delivered yet is deliberately left out of the receivable total.
    aReceber: { valor: D(pendente.valor).plus(enviado.valor).toNumber(), qtd: pendente.qtd + enviado.qtd },
    previsto: { valor: sum(prev, (l) => l.valor), qtd: prev.length, semCalculo: prev.filter((l) => !l.note.calculado).length },
    reciboNaoCobrado: { valor: sum(rn, (r) => r.valor), qtd: rn.length },
    reciboCobrado: { valor: sum(rc, (r) => r.valor), qtd: rc.length },
    reciboRecebido: { valor: sum(rr, (r) => r.valor), qtd: rr.length },
  };
}

export type SupplierRow = { key: string; nome: string; pendNotas: number; pendValor: number; enviado: number; recebido: number; saldo: number; previsto: number };
export function supplierSummary(lines: DashLine[]): { rows: SupplierRow[]; total: SupplierRow } {
  const map = new Map<string, DashLine[]>();
  for (const l of lines) { const k = supplierKey(l.note); map.set(k, [...(map.get(k) ?? []), l]); }
  const make = (key: string, nome: string, ls: DashLine[]): SupplierRow => {
    const pend = ls.filter((l) => l.stage === "pendente");
    const pendValor = sum(pend, (l) => l.valor), enviado = sum(ls, (l) => l.aberto);
    return { key, nome, pendNotas: pend.length, pendValor, enviado, recebido: sum(ls, (l) => l.recebidoPeriodo), saldo: D(pendValor).plus(enviado).toNumber(), previsto: sum(ls.filter((l) => l.stage === "previsto"), (l) => l.valor) };
  };
  return { rows: [...map.entries()].map(([k, ls]) => make(k, ls[0]!.note.fornecedor_nome, ls)), total: make("total", "Total geral", lines) };
}

const ym = (d: string | null | undefined) => (d ? d.slice(0, 7) : "");
export type MonthPoint = { mes: string; gerado: number; recebido: number; despesas: number };
/** Monthly evolution: freight generated by confirmed deliveries (by delivery date), amounts received (by payment date), load expenses (by map date). */
export function monthlySeries(lines: DashLine[], loads: LoadResult[], f: DashFilters, months = 12, today = new Date().toISOString().slice(0, 10)): MonthPoint[] {
  const points = new Map<string, MonthPoint>();
  const at = (m: string) => { const p = points.get(m) ?? { mes: m, gerado: 0, recebido: 0, despesas: 0 }; points.set(m, p); return p; };
  const end = f.ate || today; const [ey, em] = end.slice(0, 7).split("-").map(Number);
  const span = f.de ? Math.min(36, (ey! - Number(f.de.slice(0, 4))) * 12 + em! - Number(f.de.slice(5, 7)) + 1) : months;
  for (let i = span - 1; i >= 0; i--) { const d = new Date(Date.UTC(ey!, em! - 1 - i, 1)); at(d.toISOString().slice(0, 7)); }
  for (const l of lines) {
    if (l.stage !== "previsto" && l.note.entregue && points.has(ym(l.note.data_entrega))) { const p = at(ym(l.note.data_entrega)); p.gerado = D(p.gerado).plus(l.valor).toNumber(); }
    for (const pay of l.pagamentos) if (points.has(ym(pay.data))) { const p = at(ym(pay.data)); p.recebido = D(p.recebido).plus(pay.valor).toNumber(); }
  }
  for (const c of loads) if (points.has(ym(c.data))) { const p = at(ym(c.data)); p.despesas = D(p.despesas).plus(c.despesas).toNumber(); }
  return [...points.values()].sort((a, b) => a.mes.localeCompare(b.mes));
}

export type LoadResult = { id: string; numero: number; motorista: string; veiculo: string; data: string | null; previsto: number; concluido: number; recebido: number; descarga: number | null; combustivel: number | null; diarias: number | null; despesas: number; resultadoPrevisto: number; resultadoApurado: number; parcial: boolean; notas: number; semCalculo: number };
const money = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/**
 * Operating result per load from what is registered on its map. Each expense comes from one place only
 * (the load map), so client unloading receipts — a receivable — are never added again as an expense.
 * Missing expenses make the result partial; it is never the company's net profit.
 */
export function loadResults(loads: LoadRow[], lines: DashLine[], f: DashFilters): LoadResult[] {
  const byLoad = new Map<string, DashLine[]>();
  for (const l of lines) if (l.note.carga_id) byLoad.set(l.note.carga_id, [...(byLoad.get(l.note.carga_id) ?? []), l]);
  const entity = !!(f.fornecedor || f.cliente || f.cidade || f.carga || f.situacao);
  return loads.filter((c) => (!entity || byLoad.has(c.id)) && ((!f.de && !f.ate) || inPeriod(c.data, f.de, f.ate))).map((c) => {
    const ls = byLoad.get(c.id) ?? [];
    const descarga = money(c.registro?.["total_descarga"]), combustivel = money(c.registro?.["valor_combustivel"]), diarias = money(c.registro?.["diarias"]);
    const despesas = D(descarga).plus(D(combustivel)).plus(D(diarias)).toDecimalPlaces(2).toNumber();
    const previsto = sum(ls, (l) => l.valor), concluido = sum(ls.filter((l) => l.stage !== "previsto"), (l) => l.valor);
    return { id: c.id, numero: c.numero, motorista: c.motorista, veiculo: c.veiculo, data: c.data, previsto, concluido, recebido: sum(ls, (l) => sum(l.pagamentos, (p) => p.valor)), descarga, combustivel, diarias, despesas,
      resultadoPrevisto: D(previsto).minus(despesas).toNumber(), resultadoApurado: D(concluido).minus(despesas).toNumber(),
      parcial: descarga === null || combustivel === null || diarias === null || ls.some((l) => !l.note.calculado), notas: ls.length, semCalculo: ls.filter((l) => !l.note.calculado).length };
  }).sort((a, b) => b.numero - a.numero);
}

export const daysSince = (date: string | null | undefined, today: string) => (date ? Math.max(0, Math.round((Date.parse(today.slice(0, 10)) - Date.parse(date.slice(0, 10))) / 86400000)) : null);

export type Pendencia = { grupo: string; referencia: string; fornecedor: string; cliente: string; valor: number | null; dias: number | null; nota_id?: string; supplierKey?: string };
export const PENDENCIA_GRUPOS = ["Entregue, não enviada para cobrança", "Enviada, ainda não recebida", "Cálculo de frete pendente", "Sem CT-e / NFS-e registrado", "Recibo de descarga não cobrado", "Devolução com tratamento pendente"] as const;

/** No payment term is registered anywhere, so nothing is ever classified as overdue: only the days in each situation are shown. */
export function pendencias(lines: DashLine[], recibos: Recibo[], devolucoes: { id: string; controle: number; fornecedor: string; cliente: string; created_at: string }[], today: string): Pendencia[] {
  const out: Pendencia[] = [];
  const base = (l: DashLine) => ({ referencia: `NF ${l.note.numero}`, fornecedor: l.note.fornecedor_nome, cliente: l.note.cliente, nota_id: l.note.nota_id, supplierKey: supplierKey(l.note) });
  for (const l of lines) {
    if (l.stage === "pendente") {
      out.push({ grupo: PENDENCIA_GRUPOS[0], ...base(l), valor: l.note.calculado ? l.valor : null, dias: daysSince(l.note.data_entrega, today) });
      if (l.note.semDocumento) out.push({ grupo: PENDENCIA_GRUPOS[3], ...base(l), valor: l.note.calculado ? l.valor : null, dias: daysSince(l.note.data_entrega, today) });
    }
    if (l.stage === "enviada") out.push({ grupo: PENDENCIA_GRUPOS[1], ...base(l), referencia: `NF ${l.note.numero} · cobrança #${l.cobranca?.numero ?? "—"}`, valor: l.aberto, dias: daysSince(l.cobranca?.enviada_em, today) });
    if (!l.note.calculado && l.stage !== "paga" && !l.cobranca && l.note.entregue) out.push({ grupo: PENDENCIA_GRUPOS[2], ...base(l), valor: null, dias: daysSince(l.note.data_entrega, today) });
  }
  for (const r of recibos) if (r.situacao === "nao_cobrado") out.push({ grupo: PENDENCIA_GRUPOS[4], referencia: `Recibo nº ${r.numero}`, fornecedor: "—", cliente: r.cliente, valor: r.valor, dias: daysSince(r.data_descarga, today) });
  for (const d of devolucoes) out.push({ grupo: PENDENCIA_GRUPOS[5], referencia: `Devolução D${d.controle}`, fornecedor: d.fornecedor || "—", cliente: d.cliente || "—", valor: null, dias: daysSince(d.created_at, today) });
  return out.sort((a, b) => (b.dias ?? -1) - (a.dias ?? -1));
}
