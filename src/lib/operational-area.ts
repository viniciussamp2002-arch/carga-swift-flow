import { refusalHiddenFromDepot } from "@/lib/refusal";
/** Operational area of a fiscal note. Presentation only: every note stays in the single central table. */
export type OperationalArea = "deposito" | "agendamentos" | "rancheiro";
export type AreaNote = { origem?: string | null; cnpj_emissor?: string | null; romaneio_id?: string | null; agendamentos?: unknown; status?: string | null; refatura?: string | null };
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
/** Delivered notes and closed refusals are hidden from the normal depot list; a refused note still awaiting refatura stays. While searching, a delivered note shows whatever its area, so it can always be consulted here. */
export function visibleInDeposito(n: AreaNote, cnpjs: ReadonlySet<string>, includeAgendamentos: boolean, search = "") {
  const searching = !!search.trim();
  if (n.status === "entregue") return searching;
  if (refusalHiddenFromDepot(n) && !searching) return false;
  const area = noteArea(n, cnpjs);
  return area === "deposito" || (includeAgendamentos && area === "agendamentos");
}
