import Decimal from "decimal.js";
import { fmtBRL, fmtNum } from "./format";
import { pickTable } from "./print-columns";
import { unloadingOf, type NoteService, type UnloadReceipt } from "./note-services";
import { lopesReceipts } from "./lopes-billing";
import { openSupplierDocument, supplierDocumentHtml, supplierTableHtml, type SupplierDocument, type SupplierDocumentParty } from "./supplier-document";

export const isBanzeiroSupplier = (cnpj: string | null | undefined) => (cnpj ?? "").replace(/\D/g, "") === "15084386000134";
export const BANZEIRO_PRICE = 2;
/** Mirrors the server: missing volumes stay pending, never become a zero-valued freight. */
export function banzeiroFreight(volumes: number | null | undefined, price = BANZEIRO_PRICE): number | null {
  if (volumes == null || !Number.isFinite(volumes) || volumes < 0 || !Number.isFinite(price) || price < 0) return null;
  return new Decimal(volumes).times(price).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}
export function banzeiroUnloading(nota: string, manual: Map<string, NoteService>, receipts: UnloadReceipt[]) {
  return unloadingOf([nota], manual, lopesReceipts(nota, receipts));
}
export function banzeiroTotal(frete: number, descarga: number | null | undefined) {
  return new Decimal(frete).plus(descarga ?? 0).toDecimalPlaces(2).toNumber();
}
export function banzeiroAmounts(nota: string, frete: number | null, manual: Map<string, NoteService>, receipts: UnloadReceipt[]) {
  const descarga = banzeiroUnloading(nota, manual, receipts).valor ?? 0;
  return { frete, descarga, total: frete == null ? null : banzeiroTotal(frete, descarga) };
}
export type BanzeiroSheetRow = { nf: string; cliente: string; cidade: string; entrega: string; peso: number; volumes: number; valorVolume: number; descarga: number; frete: number };
export const BANZEIRO_HEADERS = ["NF", "Cliente", "Cidade / UF", "Entrega", "Peso (kg)", "Volumes", "Valor por volume", "Descarga", "Frete final"];
export const BANZEIRO_PRINT_COLUMNS = BANZEIRO_HEADERS.map((label) => ({ key: label, label }));
/** The model's concise columns; the other fields remain available in the column picker. */
export const BANZEIRO_PRINT_DEFAULTS = ["NF", "Cliente", "Volumes", "Valor por volume", "Descarga", "Frete final"];
export function banzeiroTotals(rows: BanzeiroSheetRow[]) {
  const sum = (key: "peso" | "volumes" | "descarga" | "frete") => rows.reduce((s, r) => s.plus(r[key]), new Decimal(0)).toDecimalPlaces(2).toNumber();
  return { peso: sum("peso"), volumes: sum("volumes"), descarga: sum("descarga"), frete: sum("frete") };
}
export function banzeiroSheetBody(rows: BanzeiroSheetRow[], selected = BANZEIRO_PRINT_DEFAULTS) {
  const sums = banzeiroTotals(rows);
  const t = pickTable(BANZEIRO_HEADERS, selected, {
    head: BANZEIRO_HEADERS,
    rows: rows.map((r) => [r.nf, r.cliente, r.cidade, r.entrega, fmtNum(r.peso, 2), fmtNum(r.volumes), fmtBRL(r.valorVolume), fmtBRL(r.descarga), fmtBRL(r.frete)]),
    right: [4, 5, 6, 7, 8],
    totals: ["SUB TOTAL", "", "", "", fmtNum(sums.peso, 2), fmtNum(sums.volumes), "", fmtBRL(sums.descarga), fmtBRL(sums.frete)],
  });
  return supplierTableHtml("ULTIMAS ENTREGAS NAS LOJAS", t.head, t.rows, t.right, t.totals) + `<table class="grand"><tbody><tr><td>TOTAL</td><td>${fmtBRL(sums.frete)}</td></tr></tbody></table>`;
}
function documentOptions(fornecedor: SupplierDocumentParty, rows: BanzeiroSheetRow[], selected: string[], emitidoEm?: string): SupplierDocument {
  const total = banzeiroTotals(rows).frete;
  return { title: "FRETE", fornecedor, total, body: banzeiroSheetBody(rows, selected), ...(emitidoEm ? { emitidoEm } : {}) };
}
export function banzeiroSheetHtml(fornecedor: SupplierDocumentParty, rows: BanzeiroSheetRow[], selected = BANZEIRO_PRINT_DEFAULTS, emitidoEm?: string) {
  return supplierDocumentHtml(documentOptions(fornecedor, rows, selected, emitidoEm));
}
export function openBanzeiroSheet(fornecedor: SupplierDocumentParty, rows: BanzeiroSheetRow[], selected = BANZEIRO_PRINT_DEFAULTS) {
  return openSupplierDocument(documentOptions(fornecedor, rows, selected));
}
