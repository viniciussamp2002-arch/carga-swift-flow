export interface FiscalKeyRow { chave_nfe: string | null; chaves_agrupadas: string[] }
export function validFiscalKey(key: string) { return /^\d{44}$/.test(key); }
export function classifyKey(key: string, seen: Set<string>, existing: FiscalKeyRow[]) {
  if (!validFiscalKey(key)) return "Chave de acesso inválida: são necessários 44 dígitos";
  if (seen.has(key)) return "XML repetido neste lote";
  seen.add(key);
  if (existing.some(n => n.chave_nfe === key || n.chaves_agrupadas.includes(key))) return "NF já cadastrada";
  return null;
}
export function recipientGroupKey(note: { id: string; cnpj_destinatario: string | null; carga_entrada_id?: string | null }) {
  const recipient = note.cnpj_destinatario?.replace(/\D/g, "");
  return recipient ? `${note.carga_entrada_id ?? "deposito"}:${recipient}` : `nota:${note.id}`;
}
/** Grouped view: only notes imported together via "XML agrupado" share a row; everything else stays on its own row. */
export function importGroupKey(note: { id: string; grupo_importacao?: string | null }) {
  return note.grupo_importacao ? `grp:${note.grupo_importacao}` : `nota:${note.id}`;
}
/** Manual grouping inside an inbound load: two or more notes of one recipient CNPJ/CPF; fiscal notes are never merged. */
export function manualGroupError(notes: { cnpj_destinatario?: string | null }[]) {
  if (notes.length < 2) return "Selecione ao menos duas notas para agrupar";
  const docs = notes.map(n => n.cnpj_destinatario?.replace(/\D/g, "") ?? "");
  if (docs.some(d => !d)) return "Nota sem CNPJ/CPF do destinatário não pode ser agrupada";
  if (new Set(docs).size > 1) return "Só é possível agrupar notas do mesmo cliente (mesmo CNPJ/CPF)";
  return null;
}
/** Presentation guard; `excluir_notas_entrada` decides whether deletion is safe (received notes included). */
export function inboundDeleteError(notes: { status?: string | null; carga_id?: string | null }[]) {
  if (!notes.length) return "Selecione ao menos uma nota";
  if (notes.some(n => n.carga_id || (n.status != null && n.status !== "disponivel"))) return "Nota em carga de saída ou já entregue não pode ser excluída";
  return null;
}
/** Deleting a note that already arrived, or that carries an occurrence, must be justified. */
export function inboundDeleteNeedsReason(notes: { id?: string; recebida: boolean | null }[], hasOccurrence: (id: string) => boolean = () => false) {
  return notes.some(n => n.recebida !== false || (n.id != null && hasOccurrence(n.id)));
}
