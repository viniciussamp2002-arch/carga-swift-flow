import Decimal from "decimal.js";
import type { Cobranca, Item, Pagamento } from "./billing";

export const isPiracanjuba = (cnpj: string | null | undefined) => ["02089969000530", "02089969001340"].includes((cnpj ?? "").replace(/\D/g, ""));
export type PaymentAllocation = { pagamento_id: string; cobranca_id: string; financeiro_id: string; valor: number };
export type SentItem = Item & { documento_tipo?: string | null; documento_numero?: string | null };
export type SentDocument = { key: string; cobranca: Cobranca & { titulo?: string | null }; items: SentItem[]; documento: string; tipo: string; valor: number; recebido: number; saldo: number; pagamentos: Pagamento[]; antigo: boolean };

/** The sent document and charge values are snapshots, not today's editable freight or document links. */
export function sentDocuments(cobrancas: SentDocument["cobranca"][], items: SentItem[], pagamentos: Pagamento[], allocations: PaymentAllocation[]): SentDocument[] {
  const charges = new Map(cobrancas.filter((c) => c.situacao !== "cancelada").map((c) => [c.id, c]));
  const groups = new Map<string, SentDocument>();
  for (const item of items) {
    const c = charges.get(item.cobranca_id);
    if (!item.ativo || !c) continue;
    const key = JSON.stringify([c.id, item.documento_tipo, item.documento_numero || item.financeiro_id]);
    const line = groups.get(key) ?? { key, cobranca: c, items: [], documento: item.documento_numero ?? "", tipo: item.documento_tipo ?? "", valor: 0, recebido: 0, saldo: 0, pagamentos: [], antigo: false };
    line.items.push(item); groups.set(key, line);
  }
  return [...groups.values()].map((line) => {
    const ids = new Set(line.items.map((i) => i.financeiro_id));
    const active = pagamentos.filter((p) => p.cobranca_id === line.cobranca.id && !p.estornado);
    line.valor = line.items.reduce((s, i) => s.plus(i.valor), new Decimal(0)).toNumber();
    line.pagamentos = pagamentos.filter((p) => p.cobranca_id === line.cobranca.id && (allocations.some((a) => a.pagamento_id === p.id && ids.has(a.financeiro_id)) || !allocations.some((a) => a.pagamento_id === p.id)));
    line.antigo = active.some((p) => !allocations.some((a) => a.pagamento_id === p.id));
    line.recebido = allocations.filter((a) => a.cobranca_id === line.cobranca.id && ids.has(a.financeiro_id) && active.some((p) => p.id === a.pagamento_id)).reduce((s, a) => s.plus(a.valor), new Decimal(0)).toNumber();
    // Fully paid legacy charges can be displayed as paid, but partial unallocated payments are never assigned arbitrarily.
    if (line.antigo && line.cobranca.situacao === "paga") line.recebido = line.valor;
    line.saldo = new Decimal(line.valor).minus(line.recebido).toNumber();
    return line;
  });
}