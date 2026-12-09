/** Supplier-specific billing screens. Stages, charges and freight stay the shared ones; a layout only changes how pending notes are listed and exported. */
export type BillingLayout = "padrao" | "piracanjuba";

/** Keyed by CNPJ root so every branch of the supplier gets the same screen. */
const LAYOUT_BY_CNPJ_ROOT: Record<string, BillingLayout> = { "02089969": "piracanjuba" };

export function billingLayout(cnpj: string | null | undefined): BillingLayout {
  return LAYOUT_BY_CNPJ_ROOT[(cnpj ?? "").replace(/\D/g, "").slice(0, 8)] ?? "padrao";
}

export type BillingLine<T> = {
  key: string;
  /** every note of the import group, whatever its stage */
  notas: T[];
  /** delivered and not yet sent: what this line would charge */
  pendentes: T[];
  /** not delivered yet: while any exists the line cannot be sent */
  faltam: T[];
};

/**
 * One line per import group (a loose note is its own line). A line appears while it has something to send,
 * and is only ready when no note of the group is still undelivered.
 */
export function billingLines<T>(rows: T[], get: { id: (r: T) => string; grupo: (r: T) => string | null | undefined; stage: (r: T) => string | null }): BillingLine<T>[] {
  const lines = new Map<string, BillingLine<T>>();
  for (const r of rows) {
    const g = get.grupo(r);
    const key = g ? `grupo:${g}` : `nota:${get.id(r)}`;
    const line = lines.get(key) ?? { key, notas: [], pendentes: [], faltam: [] };
    lines.set(key, line);
    line.notas.push(r);
    const st = get.stage(r);
    if (st === "pendente") line.pendentes.push(r);
    else if (st === null) line.faltam.push(r);
  }
  return [...lines.values()].filter((l) => l.pendentes.length > 0);
}

export const lineReady = <T>(l: BillingLine<T>) => l.faltam.length === 0;

/** Distinct non-empty values in first-seen order, for a cell that gathers several notes. */
export const joinDistinct = (values: (string | null | undefined)[], sep = " / ") => [...new Set(values.map((v) => (v ?? "").trim()).filter(Boolean))].join(sep);

/** Tab-separated text that pastes into a spreadsheet as one row per line and one cell per value. */
export function spreadsheetText(rows: string[][]): string {
  return rows.map((cells) => cells.map((c) => c.replace(/[\t\r\n]+/g, " ").trim()).join("\t")).join("\n");
}
