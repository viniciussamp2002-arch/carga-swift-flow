import Decimal from "decimal.js";

/** Supplier-specific billing screens. Stages, charges and freight stay the shared ones; a layout only changes how pending notes are listed and exported. */
export type BillingLayout = "padrao" | "piracanjuba" | "pallet" | "tabela";

/** Keyed by CNPJ root so every branch of the supplier gets the same screen. */
const LAYOUT_BY_CNPJ_ROOT: Record<string, BillingLayout> = { "02089969": "piracanjuba", "10329901": "pallet", "10174534": "tabela" };
const ITALAC_CNPJ_ROOT = "01257995";

export function billingLayout(cnpj: string | null | undefined): BillingLayout {
  return LAYOUT_BY_CNPJ_ROOT[(cnpj ?? "").replace(/\D/g, "").slice(0, 8)] ?? "padrao";
}

export function isItalacSupplier(cnpj: string | null | undefined): boolean {
  return (cnpj ?? "").replace(/\D/g, "").slice(0, 8) === ITALAC_CNPJ_ROOT;
}

const PAQUETA_CNPJ_ROOT = "14515522";

export function isPaquetaSupplier(cnpj: string | null | undefined): boolean {
  return (cnpj ?? "").replace(/\D/g, "").slice(0, 8) === PAQUETA_CNPJ_ROOT;
}

export type SupplierExcelRow = {
  NF: string;
  Cliente: string;
  "Cidade / UF": string;
  Entrega: string;
  Peso: number;
  "Valor NF": number;
  "CT-e / NFS-e": string;
  Frete: number | string;
};

export function buildItalacExcelRows<T>(
  rows: T[],
  selectedIds: string[],
  get: {
    id: (r: T) => string;
    nf: (r: T) => string;
    cliente: (r: T) => string;
    cidadeUf: (r: T) => string;
    entrega: (r: T) => string;
    peso: (r: T) => number;
    valorNf: (r: T) => number;
    doc: (r: T) => string;
    calculado: (r: T) => boolean;
    frete: (r: T) => number;
  },
): SupplierExcelRow[] {
  const picked = selectedIds.length > 0 ? rows.filter((r) => selectedIds.includes(get.id(r))) : rows;
  return picked.map((r) => ({
    NF: get.nf(r),
    Cliente: get.cliente(r),
    "Cidade / UF": get.cidadeUf(r),
    Entrega: get.entrega(r),
    Peso: Number(get.peso(r) || 0),
    "Valor NF": Number(get.valorNf(r) || 0),
    "CT-e / NFS-e": get.doc(r),
    Frete: get.calculado(r) ? Number(get.frete(r) || 0) : "Cálculo pendente",
  }));
}

export type PaquetaExcelRow = {
  "Nota fiscal": string;
  Cliente: string;
  Cidade: string;
  Peso: number;
  "Valor da nota": number;
  "Valor do frete": number;
};

/** Paquetá's spreadsheet contains only the selected notes and no transport-document or service columns. */
export function buildPaquetaExcelRows<T>(
  rows: T[],
  selectedIds: string[],
  get: {
    id: (r: T) => string;
    nf: (r: T) => string;
    cliente: (r: T) => string;
    cidade: (r: T) => string;
    peso: (r: T) => number;
    valorNf: (r: T) => number;
    frete: (r: T) => number;
  },
): PaquetaExcelRow[] {
  return rows.filter((r) => selectedIds.includes(get.id(r))).map((r) => ({
    "Nota fiscal": get.nf(r),
    Cliente: get.cliente(r),
    Cidade: get.cidade(r),
    Peso: Number(get.peso(r) || 0),
    "Valor da nota": Number(get.valorNf(r) || 0),
    "Valor do frete": Number(get.frete(r) || 0),
  }));
}

export function paquetaExcelTotals(rows: PaquetaExcelRow[]) {
  const sum = (pick: (r: PaquetaExcelRow) => number) => rows.reduce((total, row) => total.plus(pick(row)), new Decimal(0)).toDecimalPlaces(2).toNumber();
  return { peso: sum((r) => r.Peso), valorNf: sum((r) => r["Valor da nota"]), frete: sum((r) => r["Valor do frete"]) };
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

/** Piracanjuba pays Teresina deliveries by service invoice on a spreadsheet of its own, so one copy never mixes them with CT-e lines. */
export function copyGroup(teresina: boolean[]): "teresina" | "outras" | "misturado" | null {
  if (!teresina.length) return null;
  return teresina.every(Boolean) ? "teresina" : teresina.some(Boolean) ? "misturado" : "outras";
}

/** Fixed cells of Piracanjuba's capitals (Teresina) spreadsheet, as in the model they sent. */
const TERESINA_FIXED = { descricao: "FRETE", imposto: "NÃO", servico: "ISS_016.02", transportador: "TRANSP. DE CARGAS MERIDA LTDA", cnpj: "33.146.732/0001-43", sap: "10010850" };
/** Their plant code per branch CNPJ; an unknown branch leaves the cell empty rather than guessing. */
const CENTRO_BY_CNPJ: Record<string, string> = { "02089969000530": "5005" };
const cnpjMask = (v: string) => v.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");

export type TeresinaLine = { nfs: string; emissao: string; valor: string; dff: string; of: string; notas: string; peso: string };

/** One row of the Teresina spreadsheet, columns A to P, so it pastes on the first cell of an empty row. */
export function teresinaSheetRow(l: TeresinaLine, cnpjLbv: string | null | undefined): string[] {
  const cnpj = (cnpjLbv ?? "").replace(/\D/g, "");
  const f = TERESINA_FIXED;
  return [f.descricao, l.nfs, l.emissao, l.valor, f.imposto, f.servico, l.dff, l.of, l.notas, l.peso, l.valor, f.transportador, f.cnpj, f.sap, cnpjMask(cnpj), CENTRO_BY_CNPJ[cnpj] ?? ""];
}

/** Pallet billing (JM Cajuína): the office types the pallets of each note; freight is pallets × pallet price. */
export const VOLUMES_PER_PALLET = 100;

/** Only a hint next to the typed quantity: about 100 volumes fit one pallet. */
export const suggestPallets = (volumes: number | null | undefined) => (Number(volumes) > 0 ? Math.ceil(Number(volumes) / VOLUMES_PER_PALLET) : null);

export const palletFreight = (pallets: number, valorPallet: number) => new Decimal(pallets || 0).times(valorPallet || 0).toDecimalPlaces(2).toNumber();

/** Freight charged for one pallet-billed note: pallet freight plus client unloading, rounded to cents. */
export const palletLineTotal = (frete: number, descarga: number) => new Decimal(frete || 0).plus(descarga || 0).toDecimalPlaces(2).toNumber();

/** Reads what the office types: "1.234,56", "200" or "200.5". Empty is null; anything else invalid is NaN. */
export function parseAmount(text: string): number | null {
  const t = text.trim().replace(/^R\$\s*/, "");
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

export type PalletSheetLine = { pallets: number; frete: number; descarga: number };

/** Totals of the billing sheet: delivery freights + client unloading + the fixed industry → depot freight. */
export function palletSheetTotals(lines: PalletSheetLine[], carrada: number) {
  const sum = (pick: (l: PalletSheetLine) => number) => lines.reduce((s, l) => s.plus(pick(l) || 0), new Decimal(0));
  const frete = sum((l) => l.frete), descarga = sum((l) => l.descarga);
  return { pallets: sum((l) => l.pallets).toNumber(), frete: frete.toNumber(), descarga: descarga.toNumber(), carrada: carrada || 0, total: frete.plus(descarga).plus(carrada || 0).toDecimalPlaces(2).toNumber() };
}
