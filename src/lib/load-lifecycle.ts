export type LoadKind = "entrada" | "saida";
export type LoadAction = "excluir" | "cancelar" | "arquivar";
export const LOAD_STATE_LABEL: Record<string, string> = { ativa: "Ativa", cancelada: "Cancelada", arquivada: "Arquivada", excluida: "Excluída" };
export interface LoadInspection {
  numero: string;
  notas: number;
  status: string;
  situacao: string;
  bloqueios: string[];
  pode_excluir: boolean;
}
/** Recebimento não fecha a inclusão de XMLs; a situação administrativa fecha. */
export function canAddInboundNotes(load: { status: string; situacao: string }) {
  return load.situacao === "ativa" && ["prevista", "em_transito", "recebida_parcial", "recebida"].includes(load.status);
}
/** Status editáveis da carga de entrada: o recebido só volta a ser oferecido quando a chegada já foi confirmada, conforme as notas. */
export function inboundStatusOptions(load: { data_chegada?: string | null; notas_fiscais?: { recebida?: boolean | null }[] | null }) {
  const base = ["prevista", "em_transito"];
  if (!load.data_chegada) return base;
  const notas = load.notas_fiscais ?? [];
  return [...base, notas.some(n => !n.recebida) ? "recebida_parcial" : "recebida"];
}
export function canEditOutboundLoad(load: { status: string; situacao: string }) {
  return load.situacao === "ativa" && load.status !== "finalizada";
}
export function canRemoveOutboundNotes(load: { status: string; situacao: string }) {
  return load.situacao === "ativa" && ["separacao", "carregamento"].includes(load.status);
}
export function canUndoOutboundLoad(load: { status: string; situacao: string }) {
  return load.situacao !== "excluida" && ["separacao", "carregamento"].includes(load.status);
}
export interface NotaComCarga {
  status: string;
  carga_id?: string | null;
  planejamento_id?: string | null;
  cargas?: { status: string; situacao: string } | null;
}
/** Entram em uma carga notas disponíveis e sem outra carga; a que estiver em planejamento sai dele ao entrar (decisão do dono em 22/12/2026). */
export function canAddNotesToOutboundLoad(notes: NotaComCarga[]) {
  return notes.length > 0 && notes.every((n) => n.status === "disponivel" && !n.carga_id);
}
/** Planejamentos que perdem notas quando elas entram direto em uma carga, com a quantidade de cada um. */
export function plansLeftByNotes(notes: { planejamento_id?: string | null; planejamentos?: { numero?: string | null } | null }[]) {
  const out = new Map<string, { id: string; numero: string; notas: number }>();
  for (const n of notes) {
    if (!n.planejamento_id) continue;
    const cur = out.get(n.planejamento_id) ?? { id: n.planejamento_id, numero: n.planejamentos?.numero ?? "", notas: 0 };
    cur.notas += 1;
    out.set(n.planejamento_id, cur);
  }
  return [...out.values()];
}
/** Notas que podem voltar ao Depósito: as de uma carga ativa ainda em separação ou carregamento. */
export function notesRemovableFromOutboundLoad(notes: NotaComCarga[]) {
  return notes.filter((n) =>
    n.cargas?.situacao === "ativa"
    && ["separacao", "carregamento"].includes(String(n.cargas?.status))
    && ["separacao", "carregamento"].includes(String(n.status)));
}
/** Baixa manual pelo escritório: nota sem carga ou nota de qualquer carga ativa, mesmo antes de a carga sair (decisão do dono em 21/12/2026). */
export function canOfficeDeliverNote(n: NotaComCarga) {
  // A refused note (devolvida) is frozen until its refatura or until the refusal is undone.
  if (n.status === "entregue" || n.status === "devolvida") return false;
  if (!n.carga_id) return true;
  return n.cargas?.situacao === "ativa";
}
/** Why the office cannot deliver this note right now, in the owner's words; null when the delivery is allowed. Mirrors `baixa_direta_entrega`. */
export function officeDeliveryBlock(n: NotaComCarga & { recebida?: boolean | null }): string | null {
  if (n.status === "entregue") return "Esta nota já está entregue.";
  if (n.status === "devolvida") return "Nota recusada na entrega: registre a refatura ou desfaça a recusa antes da baixa.";
  if (n.recebida === false) return "A nota ainda não foi recebida no depósito.";
  if (!n.carga_id) return null;
  if (n.cargas?.situacao !== "ativa") return "A carga de saída desta nota não está ativa.";
  return null;
}
export function validateLoadAction(action: LoadAction, reason: string, inspection: LoadInspection) {
  if (!reason.trim()) throw new Error("Informe a justificativa");
  if (inspection.situacao === "excluida") throw new Error("Carga já excluída");
  if (action === "excluir" && !inspection.pode_excluir) throw new Error("Carga com movimentação ou vínculos: utilize cancelamento ou arquivamento");
  if (action === "cancelar" && inspection.situacao !== "ativa") throw new Error("Somente cargas ativas podem ser canceladas");
  if (action === "arquivar" && inspection.situacao === "arquivada") throw new Error("Carga já arquivada");
}