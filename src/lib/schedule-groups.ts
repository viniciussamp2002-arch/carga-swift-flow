import { importGroupKey } from "./nfe-rules";

/** Date sections follow import groups unless the office explicitly changes schedule presentation. */
export type ScheduleLike = { id: string; data_agendada: string | null; pedido?: unknown; grupo_exibicao?: string | null; nota: { id?: string; grupo_importacao?: string | null; cnpj_destinatario?: string | null; cliente?: string | null; cnpj_emissor?: string | null; fornecedor?: string | null } };
export type ScheduleEntry<T> = { header: true; key: string; date: string | null; count: number } | { header: false; key: string; rows: T[] };

function schedulePartyKey(r: ScheduleLike) {
  return JSON.stringify([(r.nota.cnpj_destinatario ?? "").replace(/\D/g, "") || (r.nota.cliente ?? "").trim().toUpperCase(),
    (r.nota.cnpj_emissor ?? "").replace(/\D/g, "") || (r.nota.fornecedor ?? "").trim().toUpperCase()]);
}

export function manualScheduleGroupError(rows: ScheduleLike[]): string | null {
  if (rows.length < 2) return "Selecione ao menos duas notas para agrupar";
  if (new Set(rows.map(schedulePartyKey)).size !== 1) return "Selecione notas do mesmo cliente e fornecedor";
  if (new Set(rows.map((r) => r.data_agendada ?? "")).size !== 1) return "Selecione notas com a mesma data de agendamento";
  return null;
}

export function groupSchedules<T extends ScheduleLike>(rows: T[]): ScheduleEntry<T>[] {
  const sorted = [...rows].sort((a, b) => (a.data_agendada ?? "9999-99-99").localeCompare(b.data_agendada ?? "9999-99-99"));
  const out: ScheduleEntry<T>[] = [];
  const byDate = new Map<string, T[]>();
  for (const r of sorted) { const k = r.data_agendada ?? ""; byDate.set(k, [...(byDate.get(k) ?? []), r]); }
  for (const [date, list] of byDate) {
    out.push({ header: true, key: `h:${date}`, date: date || null, count: list.length });
    const groups = new Map<string, T[]>();
    for (const r of list) {
      const identity = r.pedido ? "pedidos" : r.grupo_exibicao === "individual" ? `nota:${r.id}` : r.grupo_exibicao ? `manual:${r.grupo_exibicao}` : importGroupKey({ id: r.nota.id ?? r.id, grupo_importacao: r.nota.grupo_importacao });
      const k = `${identity}|${schedulePartyKey(r)}`;
      groups.set(k, [...(groups.get(k) ?? []), r]);
    }
    for (const [k, g] of groups) out.push({ header: false, key: `${date}:${k}:${g[0]!.id}`, rows: g });
  }
  return out;
}

export function triState(values: boolean[]): boolean | "indeterminate" {
  if (values.length && values.every(Boolean)) return true;
  if (values.some(Boolean)) return "indeterminate";
  return false;
}
