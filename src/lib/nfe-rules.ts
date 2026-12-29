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
/** Only an empty selection stops the button: `excluir_notas_entrada` allows notes that moved on and `previa_exclusao_notas_entrada` lists what leaves with them. */
export function inboundDeleteError(notes: unknown[]) {
  return notes.length ? null : "Selecione ao menos uma nota";
}
export type DeletePreview = { id: string; numero: string; avisos: string[]; bloqueios: string[] };
const texts = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "") : []);
/** Reads the server preview defensively: a malformed row is dropped, never shown as "nothing leaves with it". */
export function parseDeletePreview(json: unknown): DeletePreview[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const r = row as Record<string, unknown>;
    const id = r["id"];
    if (typeof id !== "string") return [];
    return [{ id, numero: String(r["numero"] ?? ""), avisos: texts(r["avisos"]), bloqueios: texts(r["bloqueios"]) }];
  });
}
/** The preview must cover every selected note before the deletion can be confirmed. */
export function deletePreviewReady(preview: DeletePreview[] | undefined, ids: string[]) {
  return !!preview && ids.length > 0 && ids.every((id) => preview.some((p) => p.id === id)) && preview.every((p) => p.bloqueios.length === 0);
}
/** Deleting a note that already arrived, carries an occurrence or moved on (load, delivery, charge) must be justified. */
export function inboundDeleteNeedsReason(notes: { id?: string; recebida: boolean | null }[], hasOccurrence: (id: string) => boolean = () => false, preview: DeletePreview[] = []) {
  return notes.some(n => n.recebida !== false || (n.id != null && hasOccurrence(n.id))) || preview.some(p => p.avisos.length > 0);
}
