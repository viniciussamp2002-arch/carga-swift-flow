export type MapNote = { numero: string; cidade: string | null; uf?: string | null; fornecedor: string | null; peso: number | string | null; volumes: number | string | null };
export type MapRow = { destino: string; fornecedor: string; peso: number; volumes: number; valor_unit?: number | null };
export type MapLines = "10" | "15" | "20" | "auto";

/** Groups a load's notes by destination city, one map line per city, keeping weight/volume totals exact. */
export function loadMapRows(notes: MapNote[]): MapRow[] {
  const groups = new Map<string, MapNote[]>();
  for (const n of notes) {
    const key = `${(n.cidade ?? "").trim().toUpperCase()}|${(n.uf ?? "").trim().toUpperCase()}`;
    groups.set(key, [...(groups.get(key) ?? []), n]);
  }
  return [...groups.values()].map((list) => {
    const first = list[0]!;
    const city = first.cidade?.trim() || "Sem cidade";
    const suppliers = [...new Set(list.map((n) => (n.fornecedor ?? "").trim()).filter(Boolean))];
    const nums = list.map((n) => n.numero).join(", ");
    return {
      destino: `${city}${first.uf ? `/${first.uf}` : ""} — ${list.length} NF${list.length > 1 ? "s" : ""} (${nums})`,
      fornecedor: suppliers.length === 1 ? suppliers[0]! : suppliers.length ? "Diversos" : "—",
      peso: list.reduce((s, n) => s + Number(n.peso || 0), 0),
      volumes: list.reduce((s, n) => s + Number(n.volumes || 0), 0),
    };
  });
}

/** Lines per page: fixed choice, or automatic (fits the data, between 10 and 20). */
export function mapLinesPerPage(choice: MapLines, rows: number): number {
  if (choice !== "auto") return Number(choice);
  return Math.min(20, Math.max(10, rows));
}

/** Totals by unit for the pickup receipt, e.g. "23 CX + 4 UN". */
export function totalsByUnit(items: { quantidade: number; unidade: string }[]): string {
  const m = new Map<string, number>();
  for (const i of items) { const u = (i.unidade || "UN").toUpperCase(); m.set(u, (m.get(u) ?? 0) + Number(i.quantidade || 0)); }
  return [...m.entries()].map(([u, q]) => `${q.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${u}`).join(" + ") || "0";
}
