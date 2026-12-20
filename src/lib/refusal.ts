import { NOTA_STATUS_COLOR, NOTA_STATUS_LABEL } from "@/lib/format";

/** Reasons offered when a note comes back refused; the office may add a free observation. */
export const REFUSAL_REASONS = ["Cliente recusou a mercadoria", "Nota vencida / fora do prazo", "Divergência de pedido ou preço", "Mercadoria avariada", "Outros"] as const;

type RefusedNote = { status?: string | null; refatura?: string | null };

/** `devolvida` is the stored status of a refused note; the refatura step only changes how it is shown. */
export function refusalStage(n: RefusedNote): "recusada" | "aguardando" | "refaturada" | null {
  if (n.status !== "devolvida") return null;
  return n.refatura === "aguardando" ? "aguardando" : n.refatura === "refaturada" ? "refaturada" : "recusada";
}
export const REFUSAL_LABEL = { recusada: "Recusada", aguardando: "Aguardando refatura", refaturada: "Refaturada" } as const;
const REFUSAL_COLOR = {
  recusada: "bg-destructive/15 text-destructive-ink border-destructive/40",
  aguardando: "bg-warning/25 text-warning-tint-foreground border-warning/60",
  refaturada: "bg-muted text-muted-foreground border-border",
} as const;

export function noteStatusLabel(n: RefusedNote): string {
  const stage = refusalStage(n);
  return stage ? REFUSAL_LABEL[stage] : NOTA_STATUS_LABEL[String(n.status)] ?? String(n.status ?? "");
}
export function noteStatusClass(n: RefusedNote): string {
  const stage = refusalStage(n);
  return stage ? REFUSAL_COLOR[stage] : NOTA_STATUS_COLOR[String(n.status)] ?? "";
}
/** Only a refused note still waiting for its new invoice stays in the depot list; closed refusals are found by search, like delivered notes. */
export function refusalHiddenFromDepot(n: RefusedNote): boolean {
  const stage = refusalStage(n);
  return stage === "recusada" || stage === "refaturada";
}

export interface RefaturaRow {
  /** Set when the new invoice is already in the system (e.g. imported by XML): it is linked, never duplicated. */
  id?: string;
  numero: string; cliente: string; cnpj_destinatario: string; cidade: string; uf: string; peso: string; valor: string; volumes: string; chave_nfe: string;
}
const bare = (v: string) => v.replace(/\D/g, "").replace(/^0+/, "");
/** First problem that would make the server refuse the refatura; null when the rows can be sent. */
export function refaturaError(originNumber: string, rows: RefaturaRow[]): string | null {
  if (!rows.length) return "Informe ao menos uma nota da refatura";
  const seen = new Set<string>();
  for (const [i, r] of rows.entries()) {
    const numero = r.numero.trim();
    const label = `Nota ${i + 1}`;
    if (!numero) return `${label}: informe o número da nova nota`;
    if (numero === originNumber.trim() || (bare(numero) !== "" && bare(numero) === bare(originNumber))) return `${label}: o número da refatura deve ser diferente do número da nota original`;
    if (seen.has(numero)) return `${label}: número repetido na lista`;
    seen.add(numero);
    if (r.id) continue;
    if (!r.cliente.trim()) return `${label}: informe o cliente`;
    const chave = r.chave_nfe.replace(/\D/g, "");
    if (chave && chave.length !== 44) return `${label}: a chave de acesso deve ter 44 números`;
  }
  return null;
}

/** Notes whose number matches what was typed, ignoring leading zeros; grouped numbers count too. */
export function matchByNumber<T extends { numero: string; numeros_agrupados?: string[] | null }>(term: string, notes: T[]): T[] {
  const wanted = bare(term);
  if (!wanted) return [];
  return notes.filter((n) => [n.numero, ...(n.numeros_agrupados ?? [])].some((x) => bare(String(x)) === wanted));
}
