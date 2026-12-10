/** Column choice shared by every printed table: changes only the report, never the records. */
export type PrintColumn = { key: string; label: string };
export type PrintTable = { head: string[]; rows: (string | number)[][]; right?: number[]; widths?: number[]; fit?: number; /** Column printed once per run of equal `groups` keys (merged cell). */ merge?: number; /** Total text per column, "" where the column has none. */ totals?: string[] };

/** Chosen keys in registry order. An empty or outdated choice falls back to the defaults, so a report never prints without columns. */
export function resolvePrintColumns(all: PrintColumn[], saved: string[] | null | undefined, defaults?: string[]): string[] {
  const keys = all.map((c) => c.key);
  const chosen = keys.filter((k) => saved?.includes(k));
  if (chosen.length) return chosen;
  const base = keys.filter((k) => defaults?.includes(k));
  return base.length ? base : keys;
}

/** Keeps only the chosen columns of a table built with every column (`keys` names them in order); widths are rescaled to 100%. */
export function pickTable(keys: string[], selected: string[], t: PrintTable): Required<Pick<PrintTable, "head" | "rows" | "right">> & Pick<PrintTable, "widths" | "fit" | "totals" | "merge"> {
  const kept = keys.flatMap((k, i) => (selected.includes(k) ? [i] : []));
  const idx = kept.length ? kept : keys.map((_, i) => i);
  const widths = t.widths?.length === keys.length ? idx.map((i) => t.widths![i] ?? 0) : undefined;
  const total = widths?.reduce((a, b) => a + b, 0) || 1;
  const fit = t.fit == null ? -1 : idx.indexOf(t.fit);
  const merge = t.merge == null ? -1 : idx.indexOf(t.merge);
  return {
    head: idx.map((i) => t.head[i] ?? ""),
    rows: t.rows.map((r) => idx.map((i) => r[i] ?? "")),
    right: (t.right ?? []).flatMap((i) => { const at = idx.indexOf(i); return at >= 0 ? [at] : []; }),
    ...(widths ? { widths: widths.map((w) => (w / total) * 100) } : {}),
    ...(fit >= 0 ? { fit } : {}),
    ...(merge >= 0 ? { merge } : {}),
    ...(t.totals?.length === keys.length ? { totals: idx.map((i) => t.totals![i] ?? "") } : {}),
  };
}
