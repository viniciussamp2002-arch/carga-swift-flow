import { supplierLabelFromNotes, type SupplierName } from "./supplier-display";
import type { ReceivingData, ReceivingNote } from "./receiving-rules";
import type { OccurrenceSnapshot } from "./receiving-reports";

/** Clone only the presentation fields; issued snapshots and their amounts remain untouched. */
export function receivingDisplaySnapshot(data: ReceivingData, name: SupplierName, sources: readonly Pick<ReceivingNote, "id" | "cnpj_emissor">[] = []): ReceivingData {
  const fiscal = data.notas.map(n => ({ ...n, cnpj_emissor: n.cnpj_emissor ?? sources.find(s => s.id === n.id)?.cnpj_emissor ?? null }));
  return { ...data, fornecedores: data.fornecedores.map(f => supplierLabelFromNotes(f, fiscal, name)), notas: data.notas.map(n => ({ ...n, fornecedor: name(n.fornecedor, fiscal.find(s => s.id === n.id)?.cnpj_emissor) })) };
}
export function occurrenceDisplaySnapshot(data: OccurrenceSnapshot, name: SupplierName, issuers: ReadonlyMap<string, string | null | undefined> = new Map()): OccurrenceSnapshot {
  return { ...data, ocorrencias: data.ocorrencias.map(o => ({ ...o, fornecedor: name(o.fornecedor, issuers.get(o.id)) })) };
}
