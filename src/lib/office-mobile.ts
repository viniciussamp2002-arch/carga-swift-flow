import { matchProof, type ProofCandidate } from "./proof-match";

/** What the AI could read from a document photographed by office staff. Every field may be missing. */
export type OfficeReading = {
  tipo?: string | null; chave?: string | null; numero?: string | null; serie?: string | null;
  chave_origem?: string | null; numero_origem?: string | null; cliente?: string | null;
  data?: string | null; valor?: number | null; numeros?: string[] | null;
};
export type OfficeCandidate = ProofCandidate & { status?: string | null; recebida?: boolean | null; carga_id?: string | null; cargas?: { status?: string | null; situacao?: string | null } | null };

/** A photo is linked automatically only when exactly one note matches; anything ambiguous goes to manual search. */
export function resolveDeliveryNote(reading: OfficeReading, candidates: OfficeCandidate[]): { nota_id: string | null; motivo?: string } {
  const m = matchProof({ chave: reading.chave ?? null, numero: reading.numero ?? null, serie: reading.serie ?? null }, candidates);
  if (m.status === "identificado") return { nota_id: m.nota_id };
  return { nota_id: null, motivo: /motorista/.test(m.motivo) ? "Nota não encontrada no sistema" : m.motivo };
}

/** Origin note of a return/refusal document: same rule, using the origin key/number the document cites. */
export function resolveOriginNote(reading: OfficeReading, candidates: OfficeCandidate[]): string | null {
  if (!reading.chave_origem && !reading.numero_origem) return null;
  const m = matchProof({ chave: reading.chave_origem ?? null, numero: reading.numero_origem ?? null, serie: null }, candidates);
  return m.status === "identificado" ? m.nota_id : null;
}

/** Notes cited in an unloading receipt: each number is linked only when it points to a single note. */
export function resolveReceiptNotes(reading: OfficeReading, candidates: OfficeCandidate[]): string[] {
  const out = new Set<string>();
  for (const numero of [reading.numero, ...(reading.numeros ?? [])]) {
    if (!numero) continue;
    const m = matchProof({ chave: null, numero, serie: null }, candidates);
    if (m.status === "identificado") out.add(m.nota_id);
  }
  return [...out];
}

/** A typed number selects the note by itself only when exactly one found note has exactly that number. */
export function exactNumberPick<T extends { numero: string }>(term: string, rows: T[]): T | null {
  if (!/^\d{1,9}$/.test(term.trim())) return null;
  const n = term.trim().replace(/^0+/, "");
  const hits = rows.filter((r) => r.numero.replace(/\D/g, "").replace(/^0+/, "") === n);
  return hits.length === 1 ? (hits[0] ?? null) : null;
}

/** Why the office cannot give delivery to this note right now (mirrors the server checks); null when allowed. */
export function deliveryBlock(n: OfficeCandidate): string | null {
  if (n.status === "entregue") return "Esta nota já está entregue — baixa duplicada bloqueada";
  if (n.status === "devolvida") return "Esta nota foi recusada na entrega — a refatura é registrada no computador";
  if (n.recebida === false) return "Nota ainda não recebida no depósito";
  if (n.carga_id && n.cargas && (n.cargas.situacao !== "ativa" || !["em_rota", "finalizada"].includes(String(n.cargas.status)))) return "A carga desta nota ainda não saiu";
  return null;
}

/** Number variants used to look notes up: the bare number and the usual 9-digit fiscal padding. */
export function numberVariants(values: (string | null | undefined)[]): string[] {
  const out = new Set<string>();
  for (const v of values) {
    const bare = String(v ?? "").replace(/\D/g, "").replace(/^0+/, "");
    if (!bare || bare.length > 9) continue;
    out.add(bare); out.add(bare.padStart(9, "0")); out.add(bare.padStart(6, "0"));
  }
  return [...out];
}

export const RECEIPT_STATUS: Record<string, string> = { nao_cobrado: "Não cobrado", cobrado: "Cobrado", recebido: "Recebido" };

export function receiptFormError(f: { valor: number | null; data: string; hoje: string }): string | null {
  if (f.valor === null || !(f.valor > 0)) return "Informe o valor da descarga";
  if (!f.data) return "Informe a data da descarga";
  if (f.data > f.hoje) return "Data da descarga não pode ser futura";
  return null;
}

/** Session flag set by "Acessar o sistema completo": phones stop being sent to the mobile portal. */
export const FULL_SYSTEM_FLAG = "tm-sistema-completo";
