import Decimal from "decimal.js";
import { COMPANY, COMPANY_BANKS } from "./company";
import { fmtBRL, fmtNum } from "./format";
import { esc, openReport, tableHtml } from "./print-report";
import { pickTable } from "./print-columns";
import { unloadingOf, type NoteService, type UnloadReceipt } from "./note-services";
import { lopesReceipts } from "./lopes-billing";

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
export type BanzeiroSheetRow = { nf: string; cliente: string; cidade: string; entrega: string; peso: number; volumes: number; descarga: number; frete: number };
export const BANZEIRO_HEADERS = ["NF", "Cliente", "Cidade / UF", "Entrega", "Peso (kg)", "Volumes", "Descarga", "Frete final"];
export const BANZEIRO_PRINT_COLUMNS = BANZEIRO_HEADERS.map((label) => ({ key: label, label }));
export function banzeiroTotals(rows: BanzeiroSheetRow[]) {
  const sum = (key: "peso" | "volumes" | "descarga" | "frete") => rows.reduce((s, r) => s.plus(r[key]), new Decimal(0)).toDecimalPlaces(2).toNumber();
  return { peso: sum("peso"), volumes: sum("volumes"), descarga: sum("descarga"), frete: sum("frete") };
}
export function banzeiroSheetBody(rows: BanzeiroSheetRow[], selected = BANZEIRO_HEADERS) {
  const sums = banzeiroTotals(rows);
  const t = pickTable(BANZEIRO_HEADERS, selected, { head: BANZEIRO_HEADERS, rows: rows.map((r) => [r.nf, r.cliente, r.cidade, r.entrega, fmtNum(r.peso, 2), fmtNum(r.volumes), fmtBRL(r.descarga), fmtBRL(r.frete)]), right: [4, 5, 6, 7], totals: ["", "", "", "", fmtNum(sums.peso, 2), fmtNum(sums.volumes), fmtBRL(sums.descarga), fmtBRL(sums.frete)] });
  return tableHtml(t.head, t.rows, t.right, undefined, undefined, t.totals) + `<h2>TOTAL A PAGAR: ${fmtBRL(sums.frete)}</h2><h2>Dados para pagamento</h2><p>Favorecido: ${esc(COMPANY.nome)} · CNPJ ${esc(COMPANY.cnpj)}</p><table><thead><tr><th>Banco</th><th>Agência</th><th>Conta corrente</th></tr></thead><tbody>${COMPANY_BANKS.map((b) => `<tr><td>${esc(b.banco)}</td><td>${esc(b.agencia)}</td><td>${esc(b.conta)}</td></tr>`).join("")}</tbody></table><p><b>Chave Pix (CNPJ): ${esc(COMPANY.cnpj)}</b></p>`;
}
export function openBanzeiroSheet(nome: string, rows: BanzeiroSheetRow[], selected = BANZEIRO_HEADERS) {
  return openReport(`Cobrança de frete — ${nome}`, [`${COMPANY.apresentacao} — ${COMPANY.nome}`, `CNPJ ${COMPANY.cnpj} · ${COMPANY.endereco}`, `${rows.length} nota(s) selecionada(s) · Frete final = volumes × valor por volume + descarga`], banzeiroSheetBody(rows, selected));
}
