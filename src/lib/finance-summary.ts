import Decimal from "decimal.js";
import { buildLayout, layoutRows, unloadingTotal, type MapGroup, type MapMode } from "./load-layout";

export function financeSummary(rows: { id: string; grupo: string; valor: number | null; previsao: boolean }[]) {
  const seen = new Set<string>();
  const groups = new Map<string, { grupo: string; notas: number; previsto: Decimal; aprovado: Decimal }>();
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    const group = groups.get(row.grupo) ?? { grupo: row.grupo, notas: 0, previsto: new Decimal(0), aprovado: new Decimal(0) };
    group.notas++;
    if (row.valor !== null) { if (row.previsao) group.previsto = group.previsto.plus(row.valor); else group.aprovado = group.aprovado.plus(row.valor); }
    groups.set(row.grupo, group);
  }
  return [...groups.values()].map(g => ({ ...g, previsto: g.previsto.toNumber(), aprovado: g.aprovado.toNumber() }));
}

export type FreightNote = {
  id: string;
  numero: string;
  fornecedor?: string | null;
  cnpj_emissor?: string | null;
  cliente?: string | null;
  cnpj_destinatario?: string | null;
  cidade?: string | null;
  uf?: string | null;
  peso?: number | string | null;
  volumes?: number | string | null;
  valor?: number | string | null;
  status?: string | null;
};

export type FreightCalculation = {
  total?: number | string | null;
  situacao?: string | null;
  memoria?: Record<string, unknown> | null;
  created_at?: string | null;
};

export type FreightFinance = {
  nota_fiscal_id: string;
  valor_frete?: number | string | null;
  valor_manual?: number | string | null;
  estado_frete?: string | null;
  previsao?: boolean | null;
  calculo_id?: string | null;
  calculos_frete?: FreightCalculation | FreightCalculation[] | null;
};

export type FreightConsultationRow = FreightNote & { finance: FreightFinance | null; frete: number | null };
export type FreightSupplierSummary = { key: string; fornecedor: string; notas: number; total: number; pendentes: number; noteIds: string[] };
export type FreightSummary = {
  notes: FreightConsultationRow[];
  fornecedores: FreightSupplierSummary[];
  notas: number;
  peso: number;
  volumes: number;
  total: number;
  entregue: number;
  naoEntregue: number;
  entregues: number;
  naoEntregues: number;
  entreguesPendentes: number;
  naoEntreguesPendentes: number;
  pendentes: number;
};

export function calculationOf(finance: FreightFinance | null | undefined): FreightCalculation | null {
  const calc = finance?.calculos_frete;
  return Array.isArray(calc) ? calc[0] ?? null : calc ?? null;
}

/** A value exists only when the current immutable calculation has a total; pending never becomes zero. */
export function currentFreightValue(finance: FreightFinance | null | undefined): number | null {
  const calc = calculationOf(finance);
  if (!calc || calc.total == null) return null;
  const value = Number(finance?.valor_frete ?? calc.total);
  return Number.isFinite(value) ? value : null;
}

/** A hand-typed value replaces the calculated total only while the calculation itself exists; null means the system value is in force. */
export function manualFreightChange(finance: FreightFinance | null | undefined): { calculado: number; manual: number } | null {
  const calc = calculationOf(finance);
  if (!calc || calc.total == null || finance?.valor_manual == null) return null;
  const calculado = Number(calc.total), manual = Number(finance.valor_manual);
  return Number.isFinite(calculado) && Number.isFinite(manual) ? { calculado, manual } : null;
}

/** Reads a typed amount in Brazilian format ("1.234,56", "249,7", "R$ 250"); returns null for anything that is not a non-negative amount. */
export function parseMoneyBR(text: string): number | null {
  let raw = text.replace(/R\$/gi, "").replace(/\s/g, "");
  if (!raw || !/^\d[\d.,]*$/.test(raw)) return null;
  if (raw.includes(",")) raw = raw.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(raw)) raw = raw.replace(/\./g, "");
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? new Decimal(value).toDecimalPlaces(2).toNumber() : null;
}

function supplierKey(note: FreightNote) {
  const cnpj = String(note.cnpj_emissor ?? "").replace(/\D/g, "");
  if (cnpj) return `cnpj:${cnpj}`;
  const name = String(note.fornecedor ?? "").trim();
  return `nome:${name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase() || "NAO-INFORMADO"}`;
}

/** Dedupes fiscal notes, groups by emitter and separates delivered from undelivered portions of the same total. */
export function buildFreightSummary(noteRows: FreightNote[], finances: FreightFinance[]): FreightSummary {
  const unique = new Map<string, FreightNote>();
  for (const note of noteRows) if (!unique.has(note.id)) unique.set(note.id, note);
  const byNote = new Map<string, FreightFinance>();
  for (const finance of finances) byNote.set(finance.nota_fiscal_id, finance);
  let peso = new Decimal(0), volumes = new Decimal(0), total = new Decimal(0), entregue = new Decimal(0), naoEntregue = new Decimal(0);
  let entregues = 0, naoEntregues = 0, entreguesPendentes = 0, naoEntreguesPendentes = 0, pendentes = 0;
  const groups = new Map<string, FreightSupplierSummary & { decimal: Decimal }>();
  const notes: FreightConsultationRow[] = [];
  for (const note of unique.values()) {
    const finance = byNote.get(note.id) ?? null;
    const frete = currentFreightValue(finance);
    const delivered = note.status === "entregue";
    peso = peso.plus(Number(note.peso ?? 0));
    volumes = volumes.plus(Number(note.volumes ?? 0));
    if (delivered) entregues++; else naoEntregues++;
    if (frete == null) { pendentes++; if (delivered) entreguesPendentes++; else naoEntreguesPendentes++; }
    else {
      total = total.plus(frete);
      if (delivered) entregue = entregue.plus(frete); else naoEntregue = naoEntregue.plus(frete);
    }
    const key = supplierKey(note);
    const group = groups.get(key) ?? { key, fornecedor: String(note.fornecedor ?? "").trim() || "Fornecedor não informado", notas: 0, total: 0, pendentes: 0, noteIds: [], decimal: new Decimal(0) };
    group.notas++;
    group.noteIds.push(note.id);
    if (frete == null) group.pendentes++; else { group.decimal = group.decimal.plus(frete); group.total = group.decimal.toNumber(); }
    groups.set(key, group);
    notes.push({ ...note, finance, frete });
  }
  return {
    notes,
    fornecedores: [...groups.values()].map(({ decimal: _decimal, ...group }) => group).sort((a, b) => a.fornecedor.localeCompare(b.fornecedor, "pt-BR")),
    notas: notes.length,
    peso: peso.toNumber(), volumes: volumes.toNumber(), total: total.toNumber(),
    entregue: entregue.toNumber(), naoEntregue: naoEntregue.toNumber(), entregues, naoEntregues, entreguesPendentes, naoEntreguesPendentes, pendentes,
  };
}

export type FreightGroupLine = { key: string; rows: FreightConsultationRow[]; peso: number; volumes: number; frete: number | null; pendentes: number };

/** Grouped consultation: notes sharing a grupo_importacao become one line whose freight is the sum of each note's own calculation; pending notes never count as zero. */
export function groupFreightRows(rows: FreightConsultationRow[], groupOf: (noteId: string) => string | null | undefined): FreightGroupLine[] {
  const lines = new Map<string, FreightConsultationRow[]>();
  for (const row of rows) {
    const group = groupOf(row.id);
    const key = group ? `grp:${group}` : `nota:${row.id}`;
    const list = lines.get(key);
    if (list) list.push(row); else lines.set(key, [row]);
  }
  return [...lines.entries()].map(([key, list]) => {
    const known = list.filter(row => row.frete != null);
    return {
      key, rows: list,
      peso: list.reduce((sum, row) => sum.plus(Number(row.peso ?? 0)), new Decimal(0)).toNumber(),
      volumes: list.reduce((sum, row) => sum.plus(Number(row.volumes ?? 0)), new Decimal(0)).toNumber(),
      frete: known.length ? known.reduce((sum, row) => sum.plus(row.frete ?? 0), new Decimal(0)).toNumber() : null,
      pendentes: list.length - known.length,
    };
  });
}

export type LoadExpenses = {
  descarga: number;
  diarias: number | null;
  combustivel: number | null;
  total: number;
  resultado: number;
  faltantes: string[];
};

function optionalNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/** Uses the existing map layout and post-trip record; saved total_descarga is not added a second time. */
export function loadOperationalExpenses(carga: any, notes: FreightNote[], freightTotal: number): LoadExpenses {
  const layout = buildLayout((carga.mapa_modo as MapMode) ?? "individual", notes, Array.isArray(carga.mapa_layout) ? carga.mapa_layout as MapGroup[] : []);
  const rows = layoutRows(layout, notes);
  const descarga = unloadingTotal(rows);
  const diarias = optionalNumber(carga.mapa_registro?.diarias);
  const combustivel = optionalNumber(carga.mapa_registro?.valor_combustivel);
  const total = new Decimal(descarga).plus(diarias ?? 0).plus(combustivel ?? 0).toNumber();
  const faltantes: string[] = [];
  if (!rows.length || rows.some(row => row.valor_unit == null)) faltantes.push("descarga");
  if (diarias == null) faltantes.push("diárias");
  if (combustivel == null) faltantes.push("combustível");
  return { descarga, diarias, combustivel, total, resultado: new Decimal(freightTotal).minus(total).toNumber(), faltantes };
}
