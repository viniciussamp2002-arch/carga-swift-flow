import { importGroupKey } from "./nfe-rules";

export function isItambeSupplier(cnpj: string | null | undefined) {
  return (cnpj ?? "").replace(/\D/g, "").slice(0, 8) === "16849231";
}

/** Presentation only: never merge different imports, even for the same client or document. */
export function itambeLines<T>(rows: T[], note: (row: T) => { id: string; grupo_importacao?: string | null }) {
  const groups = new Map<string, { key: string; rows: T[] }>();
  for (const row of rows) {
    const key = importGroupKey(note(row));
    const group = groups.get(key) ?? { key, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.values()];
}