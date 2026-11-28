import Decimal from "decimal.js";
import type { NFeItem } from "./xml-parser";
/** Classifications offered for new items; legacy reasons stay readable through RETURN_REASONS. */
export const RETURN_CLASSES: Record<string, string> = { debito: "Débito", avaria: "Avaria", falta: "Falta", sobra: "Sobra", divergencia_produto: "Divergência de produto" };
export const RETURN_REASONS: Record<string, string> = { debito: "Débito", divergencia_produto: "Divergência de produto", avaria: "Avaria", falta: "Falta", sobra: "Sobra", recusa: "Recusa do cliente", vencido: "Produto vencido", proximo_vencimento: "Próximo do vencimento", divergencia: "Divergência", outro: "Outro motivo" };
export function fiscalItems(value: unknown): NFeItem[] {
  if (!Array.isArray(value)) return [];
  return value.filter((x): x is NFeItem => !!x && typeof x.numero === "string" && typeof x.codigo === "string" && typeof x.descricao === "string" && typeof x.unidade === "string" && typeof x.quantidade === "number");
}
export function returnBalance(moves: { tipo: string; quantidade: number }[], reservations: { status: string; quantidade: number }[]) {
  const received = moves.filter(m => m.tipo === "entrada").reduce((s, m) => s.plus(m.quantidade), new Decimal(0));
  const withdrawn = moves.filter(m => m.tipo === "saida").reduce((s, m) => s.plus(m.quantidade), new Decimal(0));
  const reserved = reservations.filter(r => r.status === "ativa").reduce((s, r) => s.plus(r.quantidade), new Decimal(0));
  return { received: received.toNumber(), withdrawn: withdrawn.toNumber(), reserved: reserved.toNumber(), available: received.minus(withdrawn).minus(reserved).toNumber() };
}
export function canWithdraw(available: number, quantity: number) { return Number.isFinite(quantity) && quantity > 0 && new Decimal(quantity).lte(available); }
export function palletContents<T extends { item_id: string; quantidade: number }>(allocations: T[], exits: { item_id: string; quantidade: number }[]) {
  return allocations.map(a => ({ ...a, quantidade: new Decimal(a.quantidade).minus(exits.filter(e => e.item_id === a.item_id).reduce((s, e) => s.plus(e.quantidade), new Decimal(0))).toNumber() })).filter(a => a.quantidade > 0);
}
/** Quantities split across lots/classifications of the same XML product must not exceed the invoiced quantity. */
export function overInvoiced(lines: { item_numero: string; quantidade: number | string; quantidade_original: number | string }[]): string[] {
  const sum = new Map<string, Decimal>(); const orig = new Map<string, number>();
  for (const l of lines) { sum.set(l.item_numero, (sum.get(l.item_numero) ?? new Decimal(0)).plus(Number(l.quantidade) || 0)); orig.set(l.item_numero, Number(l.quantidade_original) || 0); }
  return [...sum].filter(([k, v]) => v.gt(orig.get(k) ?? 0)).map(([k]) => k);
}

/** Pallet distribution check: total allocated per item cannot exceed its physical quantity. */
export function overAllocated(items: { id: string; quantidade: number }[], allocations: { item_id: string; quantidade: number }[]): string[] {
  return items.filter((i) => allocations.filter((a) => a.item_id === i.id).reduce((s, a) => s.plus(a.quantidade), new Decimal(0)).gt(i.quantidade)).map((i) => i.id);
}

export const WRITE_OFF_LABEL: Record<string, string> = { coleta: "Coleta pelo fornecedor", refaturamento: "Refaturamento", venda: "Venda", doacao: "Doação", retirada: "Retirada" };
/** Fields required by each write-off modality. */
export const WRITE_OFF_FIELDS: Record<string, { key: string; label: string; required: boolean; type?: string }[]> = {
  coleta: [{ key: "fornecedor", label: "Fornecedor", required: true }, { key: "motorista", label: "Motorista", required: true }, { key: "placa", label: "Placa", required: true }, { key: "conferente", label: "Conferente", required: true }, { key: "data", label: "Data", required: true, type: "date" }, { key: "observacoes", label: "Observações", required: false }],
  refaturamento: [{ key: "nova_nf", label: "Número da nova nota fiscal", required: true }, { key: "destinatario", label: "Destinatário", required: true }, { key: "data", label: "Data", required: true, type: "date" }, { key: "observacoes", label: "Observações", required: false }],
  venda: [{ key: "comprador", label: "Comprador", required: true }, { key: "data", label: "Data", required: true, type: "date" }, { key: "valor", label: "Valor (opcional)", required: false, type: "number" }, { key: "observacoes", label: "Observações", required: false }],
  doacao: [{ key: "destinatario", label: "Destinatário", required: true }, { key: "data", label: "Data", required: true, type: "date" }, { key: "observacoes", label: "Observações", required: false }],
  retirada: [{ key: "responsavel", label: "Responsável", required: true }, { key: "funcao", label: "Função", required: true }, { key: "data", label: "Data", required: true, type: "date" }, { key: "observacoes", label: "Observações", required: false }],
};
export function missingWriteOffField(modalidade: string, dados: Record<string, string>): string | null {
  const f = (WRITE_OFF_FIELDS[modalidade] ?? []).find((x) => x.required && !(dados[x.key] ?? "").trim());
  return f ? f.label : null;
}
