/** Default on-screen sequences chosen by the office; column sorting still overrides them. */
type NotaFluxo = { status?: string | null; planejamento_id?: string | null; data_chegada?: string | null };

export const EM_PLANEJAMENTO_LABEL = "Em planejamento";
/** A note reserved in a planning board is still "disponivel" in the database; on screen it reads as "Em planejamento". */
export const isEmPlanejamento = (n: NotaFluxo) => n.status === "disponivel" && !!n.planejamento_id;

/** Depósito: disponíveis → em planejamento → separação/carregamento → em rota → demais. */
export function notaFluxoRank(n: NotaFluxo): number {
  if (isEmPlanejamento(n)) return 1;
  switch (n.status) {
    case "disponivel": return 0;
    case "separacao": return 2;
    case "carregamento": return 3;
    case "em_rota": return 4;
    default: return 5;
  }
}
export function sortNotasFluxo<T extends NotaFluxo>(rows: T[]): T[] {
  return [...rows].sort((a, b) => notaFluxoRank(a) - notaFluxoRank(b) || String(b.data_chegada ?? "").localeCompare(String(a.data_chegada ?? "")));
}

/** Cargas montadas: separação/carregamento → em rota → finalizada; dentro de cada etapa, a carga mais nova primeiro. */
export function cargaStatusRank(status: string | null | undefined): number {
  return status === "separacao" || status === "carregamento" ? 0 : status === "em_rota" ? 1 : status === "finalizada" ? 2 : 3;
}
export function sortCargasFluxo<T extends { status?: string | null; numero?: number | null }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => cargaStatusRank(a.status) - cargaStatusRank(b.status) || Number(b.numero ?? 0) - Number(a.numero ?? 0));
}

/** Cargas de entrada: pela data de carregamento na fábrica; cargas sem data ficam no fim. */
export function sortByDataCarregamento<T extends { data_carregamento?: string | null }>(rows: T[], dir: "asc" | "desc" = "desc"): T[] {
  const m = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (!a.data_carregamento || !b.data_carregamento) return a.data_carregamento ? -1 : b.data_carregamento ? 1 : 0;
    return m * a.data_carregamento.localeCompare(b.data_carregamento);
  });
}

/** Entregas em rota: one line per load (newest load first) holding its notes; display only, notes are never merged. */
export function groupNotasByCarga<T extends { carga_id?: string | null; cargas?: { numero?: number | null } | null; cidade?: string | null; peso?: number | string | null }>(notas: T[]) {
  const map = new Map<string, { id: string; numero: number; notas: T[]; peso: number; cidades: string[] }>();
  for (const n of notas) {
    if (!n.carga_id) continue;
    const g = map.get(n.carga_id) ?? { id: n.carga_id, numero: Number(n.cargas?.numero ?? 0), notas: [], peso: 0, cidades: [] };
    g.notas.push(n); g.peso += Number(n.peso ?? 0);
    if (n.cidade && !g.cidades.includes(n.cidade)) g.cidades.push(n.cidade);
    map.set(n.carga_id, g);
  }
  return [...map.values()].sort((a, b) => b.numero - a.numero);
}
