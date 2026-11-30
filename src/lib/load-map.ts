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

export type CellFit = { size: number; lines: string[] };

/**
 * Fits a map cell without cutting text: first shrinks the font on one line, then wraps into as many
 * lines as the row height holds, shrinking further. `split` wraps text at a given font size (pt) and width (mm).
 */
export function fitMapCell(text: string, width: number, rowHeight: number, base: number, split: (text: string, size: number, width: number) => string[]): CellFit {
  const maxLines = (size: number) => Math.max(1, Math.floor((rowHeight - 0.4) / (size * 0.3528 * 1.12)));
  const sizes = (min: number) => { const out: number[] = []; for (let s = base; s >= min - 1e-9; s -= 0.5) out.push(Math.round(s * 10) / 10); return out; };
  for (const size of sizes(Math.min(base, 6))) { const lines = split(text, size, width); if (lines.length <= 1) return { size, lines }; }
  const min = Math.min(base, 3.5);
  for (const size of sizes(min)) { const lines = split(text, size, width); if (lines.length <= maxLines(size)) return { size, lines }; }
  return { size: min, lines: split(text, min, width).slice(0, maxLines(min)) };
}


export type MapOccurrence = { qtd: string; produto: string; cidade: string; obs: string };
export type MapOccurrenceInput = { nota_id: string; status: string; tipo: string; quantidade?: number | string | null; unidade?: string | null; produto_codigo?: string | null; produto_descricao?: string | null; descricao?: string | null };

/**
 * Open occurrences of the load's notes for the map's "Divergências / Ocorrências" box, in the notes' order.
 * Resolved ones are left out; `notas` holds the ids of the notes to flag in the sequence.
 */
export function mapOccurrences(occs: MapOccurrenceInput[], notes: { id: string; numero: string; cidade?: string | null; uf?: string | null }[], tipoLabel: Record<string, string> = {}): { linhas: MapOccurrence[]; notas: Set<string> } {
  const order = new Map(notes.map((n, i) => [n.id, i]));
  const open = occs.filter((o) => o.status !== "resolvida" && order.has(o.nota_id)).sort((a, b) => order.get(a.nota_id)! - order.get(b.nota_id)!);
  const linhas = open.map((o) => {
    const n = notes[order.get(o.nota_id)!]!;
    const q = o.quantidade == null || o.quantidade === "" ? "" : Number(o.quantidade).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
    const desc = (o.descricao ?? "").trim();
    return {
      qtd: [q, q ? (o.unidade ?? "").trim().toUpperCase() : ""].filter(Boolean).join(" ") || "—",
      produto: [o.produto_codigo, o.produto_descricao].map((v) => (v ?? "").trim()).filter(Boolean).join(" - ") || "—",
      cidade: `${(n.cidade ?? "").trim() || "Sem cidade"}${n.uf ? `/${n.uf}` : ""}`,
      obs: `NF ${n.numero} - ${tipoLabel[o.tipo] ?? o.tipo}${desc ? `: ${desc}` : ""}`,
    };
  });
  return { linhas, notas: new Set(open.map((o) => o.nota_id)) };
}
