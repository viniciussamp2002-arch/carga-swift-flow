import Decimal from "decimal.js";

/** Service values the office keeps on a note in Finance: client unloading and daily rate. Null means nothing typed. */
export type NoteService = { descarga: number | null; diaria: number | null };
/** A client unloading receipt (not cancelled): one amount however many notes it covers. */
export type UnloadReceipt = { id: string; numero: number; valor: number; notas: string[]; situacao?: string; data?: string | null; cobradoEm?: string | null; fatura?: string };

const sum = (values: number[]) => values.reduce((s, v) => s.plus(v || 0), new Decimal(0)).toDecimalPlaces(2).toNumber();

/**
 * Unloading of one finance line (one or several notes). A typed value always wins; otherwise the receipts
 * linked to the notes are used, each receipt counted once even when it covers several notes of the line.
 */
export function unloadingOf(noteIds: string[], manual: Map<string, NoteService>, receipts: UnloadReceipt[]): { valor: number | null; manual: boolean; recibos: number[] } {
  const typed = noteIds.map((id) => manual.get(id)?.descarga).filter((v): v is number => v != null);
  if (typed.length) return { valor: sum(typed), manual: true, recibos: [] };
  const linked = receipts.filter((r) => r.notas.some((n) => noteIds.includes(n)));
  if (!linked.length) return { valor: null, manual: false, recibos: [] };
  return { valor: sum(linked.map((r) => r.valor)), manual: false, recibos: linked.map((r) => r.numero) };
}

/** Daily rate of one finance line: only what was typed. */
export function dailyOf(noteIds: string[], manual: Map<string, NoteService>): number | null {
  const typed = noteIds.map((id) => manual.get(id)?.diaria).filter((v): v is number => v != null);
  return typed.length ? sum(typed) : null;
}
