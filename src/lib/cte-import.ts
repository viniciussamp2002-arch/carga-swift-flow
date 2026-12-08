/** CT-e XML reading and matching to the fiscal notes it carries. Only the transport-document link changes; notes and freight are untouched. */
export interface ParsedCte {
  chave: string;
  numero: string;
  serie: string;
  data_emissao: string | null;
  emitente: string;
  valor: number | null;
  /** access keys of the NF-e listed in the CT-e, in file order, without repeats */
  chaves_nfe: string[];
}
export type CteNote = { id: string; numero: string; chave_nfe?: string | null; chaves_agrupadas?: string[] | null; doc: { tipo: string; numero: string } | null };
export type CtePlan = {
  cte: ParsedCte;
  /** notes without any document: receive this CT-e */
  vincular: CteNote[];
  /** notes already carrying this same CT-e */
  ja: CteNote[];
  /** notes carrying another document: only changed when the user asks to replace */
  conflitos: CteNote[];
  /** NF-e keys of the CT-e that are not registered */
  ausentes: string[];
};

const tag = (xml: string, name: string) => new RegExp(`<${name}\\b[^>]*>([^<]*)</${name}>`).exec(xml)?.[1]?.trim() ?? "";
const block = (xml: string, name: string) => new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`).exec(xml)?.[1] ?? "";

export function parseCteXml(source: string): ParsedCte | { error: string } {
  const xml = source.replace(/(<\/?)[\w.-]+:([\w.-]+)/g, "$1$2");
  const head = /<infCte\b[^>]*>/.exec(xml)?.[0];
  if (!head) return { error: /<infNFe\b[^>]*\bId=/.test(xml) ? "Este arquivo é uma NF-e, não um CT-e" : "Não é um XML de CT-e válido" };
  const chave = /\bId="CTe(\d{44})"/.exec(head)?.[1];
  if (!chave) return { error: "Chave de acesso do CT-e inválida: são necessários 44 dígitos" };
  const ide = block(xml, "ide");
  const numero = tag(ide, "nCT").replace(/^0+(?=\d)/, "");
  if (!numero) return { error: "CT-e sem número" };
  const valor = parseFloat(tag(block(xml, "vPrest"), "vTPrest"));
  const chaves = [...xml.matchAll(/<infNFe\b[^>]*>[\s\S]*?<chave>\s*(\d{44})\s*<\/chave>/g)].map((m) => m[1]!);
  return {
    chave, numero, serie: tag(ide, "serie"), data_emissao: tag(ide, "dhEmi").slice(0, 10) || null,
    emitente: tag(block(xml, "emit"), "xNome"), valor: Number.isFinite(valor) ? valor : null, chaves_nfe: [...new Set(chaves)],
  };
}

/** NF number written inside a 44-digit access key, to name a note that is not registered. */
export const numeroDaChave = (chave: string) => String(Number(chave.slice(25, 34)));

/**
 * Decides, per CT-e, which notes receive the number. A note keeps its current document unless the user asks to replace it,
 * and a note claimed by an earlier CT-e of the same batch is treated as already documented.
 */
export function planCteLinks(ctes: ParsedCte[], notes: CteNote[]): CtePlan[] {
  const byKey = new Map<string, CteNote>();
  for (const n of notes) for (const k of [n.chave_nfe, ...(n.chaves_agrupadas ?? [])]) if (k && !byKey.has(k)) byKey.set(k, n);
  const claimed = new Map<string, string>();
  return ctes.map((cte) => {
    const plan: CtePlan = { cte, vincular: [], ja: [], conflitos: [], ausentes: [] };
    const seen = new Set<string>();
    for (const k of cte.chaves_nfe) {
      const n = byKey.get(k);
      if (!n) { plan.ausentes.push(k); continue; }
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      const doc = claimed.has(n.id) ? { tipo: "cte", numero: claimed.get(n.id)! } : n.doc;
      if (!doc) { plan.vincular.push(n); claimed.set(n.id, cte.numero); }
      else if (doc.tipo === "cte" && doc.numero === cte.numero) plan.ja.push(n);
      else plan.conflitos.push({ ...n, doc });
    }
    return plan;
  });
}

/** Text shown in tables for a note's transport document: the CT-e number alone, NFS-e marked as such. */
export const docLabel = (doc: { tipo: string; numero: string } | null | undefined) => !doc ? "" : doc.tipo === "cte" ? doc.numero : `NFS-e ${doc.numero}`;
