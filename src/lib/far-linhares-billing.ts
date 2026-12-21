import Decimal from "decimal.js";
import { COMPANY } from "./company";
import { fmtBRL, fmtNum } from "./format";
import { openReport, tableHtml } from "./print-report";
import { pickTable } from "./print-columns";

export const isFarLinharesSupplier = (cnpj: string | null | undefined) => (cnpj ?? "").replace(/\D/g, "") === "09423818000191";

export function farLinharesPercent(valorNf: number, frete: number, memoria: any, valorManual?: number | null): number | null {
  if (valorManual == null) {
    const metodo = memoria?.regras_aplicadas?.metodo ?? memoria?.regras_aplicadas?.simples?.metodo;
    const tarifa = Number(memoria?.tarifa ?? memoria?.regras_aplicadas?.tarifa ?? memoria?.regras_aplicadas?.simples?.percentual);
    if (metodo === "percentual" && Number.isFinite(tarifa) && tarifa > 0) return tarifa;
  }
  if (valorNf > 0) return new Decimal(frete).div(valorNf).times(100).toDecimalPlaces(2).toNumber();
  return null;
}

export function fmtPercent(pct: number | null): string {
  if (pct == null) return "—";
  return `${fmtNum(pct, pct % 1 === 0 ? 0 : 2)}%`;
}

export type FarLinharesSheetRow = { nf: string; cliente: string; cidade: string; entrega: string; peso: number; valorNf: number; percentual: number | null; frete: number };
export const FAR_LINHARES_SHEET_HEADERS = ["NF", "Cliente", "Cidade / UF", "Entrega", "Peso (kg)", "Valor NF", "% NF", "Frete"];
export const FAR_LINHARES_PRINT_COLUMNS = FAR_LINHARES_SHEET_HEADERS.map((label) => ({ key: label, label }));

export function farLinharesSheetTable(rows: FarLinharesSheetRow[], selected = FAR_LINHARES_SHEET_HEADERS) {
  const sum = (key: "peso" | "valorNf" | "frete") => rows.reduce((s, r) => s.plus(r[key]), new Decimal(0)).toDecimalPlaces(2).toNumber();
  const t = pickTable(FAR_LINHARES_SHEET_HEADERS, selected, {
    head: FAR_LINHARES_SHEET_HEADERS,
    rows: rows.map((r) => [r.nf, r.cliente, r.cidade, r.entrega, fmtNum(r.peso, 2), fmtBRL(r.valorNf), fmtPercent(r.percentual), fmtBRL(r.frete)]),
    right: [4, 5, 6, 7],
    totals: ["", "", "", "", fmtNum(sum("peso"), 2), fmtBRL(sum("valorNf")), "", fmtBRL(sum("frete"))],
  });
  return tableHtml(t.head, t.rows, t.right, undefined, undefined, t.totals);
}

export function openFarLinharesSheet(fornecedor: string, rows: FarLinharesSheetRow[], selected = FAR_LINHARES_SHEET_HEADERS) {
  return openReport(`Cobrança de frete — ${fornecedor}`, [
    `${COMPANY.apresentacao} — ${COMPANY.nome}`,
    `CNPJ ${COMPANY.cnpj} · ${COMPANY.endereco}`,
    `${rows.length} nota(s) selecionada(s)`,
  ], farLinharesSheetTable(rows, selected));
}