export const AG_STATUS_LABEL: Record<string, string> = {
  nao_solicitado: "Não solicitado", solicitado: "Solicitado", aguardando_confirmacao: "Aguardando confirmação",
  confirmado: "Confirmado", reagendado: "Reagendado", cancelado: "Cancelado",
};
export const REC_CLIENTE_LABEL: Record<string, string> = {
  aguardando_entrada: "Aguardando entrada", entrada_realizada: "Entrada realizada", entrada_recusada: "Entrada recusada",
};
export const ENTRADA_STATUS_LABEL: Record<string, string> = {
  prevista: "Prevista", em_transito: "Em trânsito", recebida_parcial: "Recebida parcialmente", recebida: "Recebida", cancelada: "Cancelada",
};
export const onlyDigits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

/** Single status shown in Agendamentos. The first four are chosen by the office (stored as the existing flags); delivery stages come from the note. */
export type ScheduleStage = "nao_solicitado" | "solicitado" | "agendado" | "entrada" | "em_entrega" | "entregue";
export const STAGE_LABEL: Record<ScheduleStage, string> = {
  nao_solicitado: "Não solicitado", solicitado: "Solicitado", agendado: "Agendado", entrada: "Dado entrada", em_entrega: "Em entrega", entregue: "Entregue",
};
export const MANUAL_STAGES = ["nao_solicitado", "solicitado", "agendado", "entrada"] as const;
export type ManualStage = (typeof MANUAL_STAGES)[number];
export const STAGE_FLAGS: Record<ManualStage, { solicitado: boolean; agendado: boolean; entrada_realizada: boolean }> = {
  nao_solicitado: { solicitado: false, agendado: false, entrada_realizada: false },
  solicitado: { solicitado: true, agendado: false, entrada_realizada: false },
  agendado: { solicitado: true, agendado: true, entrada_realizada: false },
  entrada: { solicitado: true, agendado: true, entrada_realizada: true },
};
export const STAGE_CLASS: Record<ScheduleStage, string> = {
  nao_solicitado: "bg-yellow-200 text-yellow-950 border-yellow-400",
  solicitado: "bg-blue-600 text-white border-blue-700",
  agendado: "bg-sky-200 text-sky-950 border-sky-400",
  entrada: "bg-violet-200 text-violet-950 border-violet-400",
  em_entrega: "bg-orange-200 text-orange-950 border-orange-400",
  entregue: "bg-zinc-200 text-zinc-800 border-zinc-400",
};
export function scheduleStage(ag: { solicitado?: boolean | null; agendado?: boolean | null; entrada_realizada?: boolean | null }, notaStatus: string | null | undefined): ScheduleStage {
  if (notaStatus === "entregue") return "entregue";
  if (notaStatus === "em_rota") return "em_entrega";
  if (ag.entrada_realizada) return "entrada";
  if (ag.agendado) return "agendado";
  return ag.solicitado ? "solicitado" : "nao_solicitado";
}
