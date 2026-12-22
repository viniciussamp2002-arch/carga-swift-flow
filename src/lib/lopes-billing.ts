import Decimal from "decimal.js";
import { dailyOf, unloadingOf, type NoteService, type UnloadReceipt } from "./note-services";
import { COMPANY } from "./company";
import { fmtBRL, fmtNum } from "./format";
import { openReport, tableHtml } from "./print-report";
import { pickTable } from "./print-columns";

export const isLopesSupplier = (cnpj: string | null | undefined) => (cnpj ?? "").replace(/\D/g, "") === "74175159000183";

export const isUrbanoSaoGabrielSupplier = (cnpj: string | null | undefined) => (cnpj ?? "").replace(/\D/g, "") === "84432111000248";

export const isUrbanoFormosaSupplier = (cnpj: string | null | undefined) => (cnpj ?? "").replace(/\D/g, "") === "84432111002100";

export const lopesBoletoValid = (numero: string, vencimento: string) => numero.trim().length > 0 && numero.trim().length <= 100 && /^\d{4}-\d{2}-\d{2}$/.test(vencimento);

/** Allocate receipt cents once across all linked notes, independent of filters or selection. */
export function lopesReceipts(nota: string, receipts: UnloadReceipt[]): UnloadReceipt[] {
  return receipts.filter((r) => r.notas.includes(nota)).map((r) => {
    const ids = [...new Set(r.notas)].sort();
    const cents = new Decimal(r.valor).times(100).round().toNumber();
    const share = Math.floor(cents / ids.length) + (ids.indexOf(nota) < cents % ids.length ? 1 : 0);
    return { ...r, valor: share / 100, notas: [nota] };
  });
}

export function lopesAmounts(nota: string, frete: number | null, manual: Map<string, NoteService>, receipts: UnloadReceipt[]) {
  const descarga = unloadingOf([nota], manual, lopesReceipts(nota, receipts)).valor ?? 0;
  const diaria = dailyOf([nota], manual) ?? 0;
  return { frete, descarga, diaria, total: frete == null ? null : new Decimal(frete).plus(descarga).plus(diaria).toDecimalPlaces(2).toNumber() };
}

export type LopesSheetRow = { nf: string; cliente: string; cidade: string; entrega: string; peso: number; valorNf: number; doc: string; frete: number; descarga: number; diaria: number; total: number };
export const LOPES_SHEET_HEADERS = ["NF", "Cliente", "Cidade / UF", "Entrega", "Peso (kg)", "Valor NF", "CT-e / NFS-e", "Frete base", "Descarga", "Diária", "Frete total"];
export const LOPES_PRINT_COLUMNS = LOPES_SHEET_HEADERS.map((label) => ({ key: label, label }));

export function lopesSheetTable(rows: LopesSheetRow[], selected = LOPES_SHEET_HEADERS) {
  const sum = (key: "peso" | "valorNf" | "frete" | "descarga" | "diaria" | "total") => rows.reduce((s, r) => s.plus(r[key]), new Decimal(0)).toDecimalPlaces(2).toNumber();
  const t = pickTable(LOPES_SHEET_HEADERS, selected, {
    head: LOPES_SHEET_HEADERS, rows: rows.map((r) => [r.nf, r.cliente, r.cidade, r.entrega, fmtNum(r.peso, 2), fmtBRL(r.valorNf), r.doc || "—", fmtBRL(r.frete), fmtBRL(r.descarga), fmtBRL(r.diaria), fmtBRL(r.total)]), right: [4, 5, 7, 8, 9, 10],
    totals: ["", "", "", "", fmtNum(sum("peso"), 2), fmtBRL(sum("valorNf")), "", fmtBRL(sum("frete")), fmtBRL(sum("descarga")), fmtBRL(sum("diaria")), fmtBRL(sum("total"))],
  });
  return tableHtml(t.head, t.rows, t.right, undefined, undefined, t.totals);
}

export function openLopesSheet(fornecedor: string, rows: LopesSheetRow[], selected = LOPES_SHEET_HEADERS) {
  return openReport(`Cobrança de frete — ${fornecedor}`, [
    `${COMPANY.apresentacao} — ${COMPANY.nome}`, `CNPJ ${COMPANY.cnpj} · ${COMPANY.endereco}`,
    `${rows.length} nota(s) selecionada(s) · Frete total = frete base + descarga + diária`,
  ], lopesSheetTable(rows, selected));
}