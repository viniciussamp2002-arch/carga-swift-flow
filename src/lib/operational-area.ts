/** Operational area of a fiscal note. Presentation only: every note stays in the single central table. */
export type OperationalArea = "deposito" | "agendamentos" | "rancheiro";
export type AreaNote = { origem?: string | null; cnpj_emissor?: string | null; romaneio_id?: string | null; agendamentos?: unknown };
const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

/** Rancheiro notes are identified by the supplier registration (CNPJ), the romaneio link or the Rancheiro billing origin, never by trade name. */
export function isRancheiroNote(n: AreaNote, cnpjs: ReadonlySet<string>) {
  return !!n.romaneio_id || n.origem === "rancheiro" || (!!digits(n.cnpj_emissor) && cnpjs.has(digits(n.cnpj_emissor)));
}
/** The scheduling link is created by the database for clients flagged "necessita de agendamento". */
export function needsScheduling(n: AreaNote) {
  return Array.isArray(n.agendamentos) ? n.agendamentos.length > 0 : !!n.agendamentos;
}
/** Main area: Rancheiro keeps its notes (even when they also need scheduling); scheduling clients go to Agendamentos; the rest is the depot. */
export function noteArea(n: AreaNote, cnpjs: ReadonlySet<string>): OperationalArea {
  if (isRancheiroNote(n, cnpjs)) return "rancheiro";
  return needsScheduling(n) ? "agendamentos" : "deposito";
}
/** Notes listed in Depósito: general depot by default, or depot + scheduling when "Mostrar todas" is active. Rancheiro stays in its own tab. */
export function visibleInDeposito(n: AreaNote, cnpjs: ReadonlySet<string>, includeAgendamentos: boolean) {
  const area = noteArea(n, cnpjs);
  return area === "deposito" || (includeAgendamentos && area === "agendamentos");
}
