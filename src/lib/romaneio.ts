/** Rancheiro romaneio: derived delivery progress, pending items and the consolidated freight (sum of its notes, never an extra charge). */
import Decimal from "decimal.js";

export type RomaneioNote = { id: string; numero: string; status: string; recebida?: boolean | null; carga_id?: string | null; planejamento_id?: string | null; cidade?: string | null; uf?: string | null; peso?: number | string | null; volumes?: number | string | null; cargas?: { numero?: number | null; status?: string | null } | null };
export type RomaneioReturn = { id: string; controle: number; nota_origem_id: string | null; peso_devolvido: number | string | null; documental: string };
export type RomaneioFinance = { nota_fiscal_id: string; valor_manual?: number | string | null; calculo: { total: number | string | null; memoria: Record<string, unknown> | null } | null };

export const ROMANEIO_STATUS_LABEL: Record<string, string> = { preparacao: "Em preparação", faturado: "Faturado", finalizado: "Finalizado", cancelado: "Cancelado" };
const DELIVERED = ["entregue", "devolvida"];
const dec = (v: unknown) => new Decimal(Number(v) || 0);

export function romaneioProgress(notes: RomaneioNote[], pendingProofNotes: ReadonlySet<string>, openOccurrenceNotes: ReadonlySet<string>, returns: RomaneioReturn[]) {
  const withReturn = new Set(returns.map((d) => d.nota_origem_id));
  return {
    total: notes.length,
    entregues: notes.filter((n) => DELIVERED.includes(n.status)).length,
    pendentes: notes.filter((n) => !DELIVERED.includes(n.status)).length,
    aguardandoAprovacao: notes.filter((n) => !DELIVERED.includes(n.status) && pendingProofNotes.has(n.id)).length,
    comOcorrencia: notes.filter((n) => openOccurrenceNotes.has(n.id)).length,
    comDevolucao: notes.filter((n) => withReturn.has(n.id)).length,
  };
}

/** Operational situation shown in the list: the romaneio follows its notes, it is never "delivered" by decree. */
export function romaneioSituacao(status: string, notes: RomaneioNote[]): string {
  if (status !== "faturado") return ROMANEIO_STATUS_LABEL[status] ?? status;
  if (!notes.length) return "Faturado";
  if (notes.every((n) => DELIVERED.includes(n.status))) return "Entregue — pronto para finalizar";
  if (notes.some((n) => n.status === "em_rota" || n.cargas?.status === "em_rota")) return "Em rota";
  if (notes.some((n) => n.status === "separacao" || n.status === "carregamento")) return "Em separação";
  if (notes.some((n) => n.planejamento_id)) return "Planejado";
  if (notes.some((n) => n.recebida === false)) return "Aguardando disponibilidade física";
  return "Faturado";
}

/** A return counts for the freight discount once it has a confirmed weight. */
export const returnIsPending = (d: RomaneioReturn) => d.peso_devolvido === null || d.peso_devolvido === undefined || d.documental === "pendente";

/**
 * Consolidated freight: each note keeps its own calculation (own destination and rule); the romaneio only adds them up.
 * Original weight is the fiscal weight and is never changed; the net weight exists only for charging.
 */
export function romaneioFinance(notes: RomaneioNote[], finances: RomaneioFinance[], returns: RomaneioReturn[]) {
  const fin = new Map(finances.map((f) => [f.nota_fiscal_id, f]));
  let pesoOriginal = new Decimal(0), pesoDevolvido = new Decimal(0), pesoLiquido = new Decimal(0), freteOriginal = new Decimal(0), freteFinal = new Decimal(0), pendentes = 0;
  const linhas = notes.map((n) => {
    const dev = returns.filter((d) => d.nota_origem_id === n.id && !returnIsPending(d)).reduce((s, d) => s.plus(dec(d.peso_devolvido)), new Decimal(0));
    const original = dec(n.peso); const liquido = Decimal.max(original.minus(dev), 0);
    const calc = fin.get(n.id)?.calculo ?? null;
    const manual = fin.get(n.id)?.valor_manual;
    /** A hand-corrected value (definir_frete_manual) is the note's final freight; the calculation stays as its original reference. */
    const total = calc?.total === null || calc?.total === undefined ? null : manual === null || manual === undefined ? dec(calc.total) : dec(manual);
    const mem = calc?.memoria ?? {};
    const totalOriginal = total === null ? null : mem["total_original"] === null || mem["total_original"] === undefined ? total : dec(mem["total_original"]);
    pesoOriginal = pesoOriginal.plus(original); pesoDevolvido = pesoDevolvido.plus(dev); pesoLiquido = pesoLiquido.plus(liquido);
    if (total === null || totalOriginal === null) pendentes++; else { freteFinal = freteFinal.plus(total); freteOriginal = freteOriginal.plus(totalOriginal); }
    /** Weight recorded but the stored calculation still uses another returned weight: needs recalculation or an authorized adjustment. */
    const desatualizado = total !== null && !dec(mem["peso_devolvido"]).equals(dev);
    return { id: n.id, numero: n.numero, pesoOriginal: original.toNumber(), pesoDevolvido: dev.toNumber(), pesoLiquido: liquido.toNumber(), freteOriginal: totalOriginal?.toNumber() ?? null, freteFinal: total?.toNumber() ?? null, ajuste: total !== null && totalOriginal !== null ? total.minus(totalOriginal).toNumber() : null, desatualizado };
  });
  return {
    linhas, pendentes, devolucoesPendentes: returns.filter(returnIsPending).length, desatualizadas: linhas.filter((l) => l.desatualizado).length,
    pesoOriginal: pesoOriginal.toNumber(), pesoDevolvido: pesoDevolvido.toNumber(), pesoLiquido: pesoLiquido.toNumber(),
    freteOriginal: freteOriginal.toNumber(), freteFinal: freteFinal.toNumber(), ajustes: freteFinal.minus(freteOriginal).toNumber(),
  };
}

/** What still blocks (or should be reviewed before) closing the romaneio. Payment is not required to finish the logistics. */
export function finalizationIssues(p: ReturnType<typeof romaneioProgress>, returns: RomaneioReturn[], fretePendente: number): { bloqueios: string[]; avisos: string[] } {
  const bloqueios: string[] = []; const avisos: string[] = [];
  if (!p.total) bloqueios.push("Romaneio sem notas fiscais");
  if (p.pendentes) bloqueios.push(`${p.pendentes} nota(s) sem entrega confirmada${p.aguardandoAprovacao ? ` (${p.aguardandoAprovacao} aguardando aprovação do canhoto)` : ""}`);
  const dp = returns.filter(returnIsPending).length;
  if (dp) bloqueios.push(`${dp} devolução(ões) pendente(s) de conferência ou de peso`);
  if (p.comOcorrencia) avisos.push(`${p.comOcorrencia} nota(s) com ocorrência em aberto`);
  if (fretePendente) avisos.push(`${fretePendente} nota(s) com cálculo de frete pendente`);
  return { bloqueios, avisos };
}

/** A billed romaneio stays editable (number, date, notes) until it is finalized; drafts are edited in the preparation dialog. */
export const canEditRomaneio = (status: string) => status === "faturado";

/**
 * Why a set of billed notes cannot be moved to `destino` (null = "sem romaneio"). Empty list = allowed.
 * Mirrors `romaneio_mover_notas`: only the romaneio link changes, never the note, its delivery or its freight.
 */
export function moveBlockers(notes: { numero: string; romaneio_id?: string | null }[], romaneios: { id: string; numero: string; status: string }[], destino: string | null): string[] {
  const byId = new Map(romaneios.map((r) => [r.id, r]));
  const out: string[] = [];
  if (!notes.length) out.push("Selecione ao menos uma nota");
  if (destino !== null) {
    const d = byId.get(destino);
    if (!d) out.push("Romaneio de destino não encontrado");
    else if (d.status !== "faturado") out.push(`O romaneio ${d.numero} não aceita notas (${ROMANEIO_STATUS_LABEL[d.status] ?? d.status})`);
  }
  const travados = new Set(notes.filter((n) => n.romaneio_id && n.romaneio_id !== destino && byId.get(n.romaneio_id)?.status === "finalizado").map((n) => byId.get(n.romaneio_id!)!.numero));
  for (const num of travados) out.push(`O romaneio ${num} já foi finalizado: as notas dele não podem ser movidas`);
  if (notes.length && notes.every((n) => (n.romaneio_id ?? null) === destino)) out.push(destino === null ? "As notas selecionadas já estão sem romaneio" : "As notas selecionadas já estão nesse romaneio");
  return out;
}
