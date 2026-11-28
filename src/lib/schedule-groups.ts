/** Schedules shown in date sections; notes share a row only when client, supplier and scheduled date match. */
export type ScheduleLike = { id: string; data_agendada: string | null; nota: { cnpj_destinatario?: string | null; cliente?: string | null; fornecedor?: string | null } };
export type ScheduleEntry<T> = { header: true; key: string; date: string | null; count: number } | { header: false; key: string; rows: T[] };

export function groupSchedules<T extends ScheduleLike>(rows: T[]): ScheduleEntry<T>[] {
  const sorted = [...rows].sort((a, b) => (a.data_agendada ?? "9999-99-99").localeCompare(b.data_agendada ?? "9999-99-99"));
  const out: ScheduleEntry<T>[] = [];
  const byDate = new Map<string, T[]>();
  for (const r of sorted) { const k = r.data_agendada ?? ""; byDate.set(k, [...(byDate.get(k) ?? []), r]); }
  for (const [date, list] of byDate) {
    out.push({ header: true, key: `h:${date}`, date: date || null, count: list.length });
    const groups = new Map<string, T[]>();
    for (const r of list) {
      const k = `${(r.nota.cnpj_destinatario ?? "").replace(/\D/g, "") || (r.nota.cliente ?? "").trim().toUpperCase()}|${(r.nota.fornecedor ?? "").trim().toUpperCase()}`;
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
