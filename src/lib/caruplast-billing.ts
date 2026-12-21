import Decimal from "decimal.js";
import { COMPANY, COMPANY_BANKS } from "./company";
import { fmtBRL, fmtNum } from "./format";
import { esc, openReport, tableHtml } from "./print-report";
import { pickTable } from "./print-columns";

/** Caruplast is billed from its agreement letter, not from a registered freight rule. Rates mirror `enviar_cobranca_caruplast`, which rejects a diverging total. */
export const isCaruplastSupplier = (cnpj: string | null | undefined) => (cnpj ?? "").replace(/\D/g, "").slice(0, 8) === "10174534";

export const CARUPLAST_RATES = { descargaTonelada: 40, paletizacao: 20, paleteMadeira: 35, carreta: 1450, truck: 850, toco: 700 };
export type CaruplastQty = { paletes: number; paletesMadeira: number; carretas: number; trucks: number; tocos: number };
export type CaruplastLine = { descricao: string; qtd: number; unitario: number; valor: number };
export const CARUPLAST_EMPTY: CaruplastQty = { paletes: 0, paletesMadeira: 0, carretas: 0, trucks: 0, tocos: 0 };

/** Whole quantity typed by the user: empty is zero, anything else invalid is NaN. */
export function parseQty(text: string): number {
  const t = text.trim();
  if (!t) return 0;
  return /^\d{1,4}$/.test(t) ? Number(t) : NaN;
}

/** Depot unloading of one note: R$ per tonne over the note weight in kg. */
export const caruplastUnloading = (pesoKg: number | null | undefined) =>
  new Decimal(pesoKg || 0).div(1000).times(CARUPLAST_RATES.descargaTonelada).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();

export function caruplastCharge(pesosKg: (number | null | undefined)[], q: CaruplastQty) {
  const descarga = pesosKg.reduce<Decimal>((s, p) => s.plus(caruplastUnloading(p)), new Decimal(0));
  const lines: CaruplastLine[] = ([
    ["Paletização", q.paletes, CARUPLAST_RATES.paletizacao],
    ["Palete de madeira", q.paletesMadeira, CARUPLAST_RATES.paleteMadeira],
    ["Entrega capital — Carreta", q.carretas, CARUPLAST_RATES.carreta],
    ["Entrega capital — Truck", q.trucks, CARUPLAST_RATES.truck],
    ["Entrega capital — Toco", q.tocos, CARUPLAST_RATES.toco],
  ] as const).filter(([, qtd]) => qtd > 0).map(([descricao, qtd, unitario]) => ({ descricao, qtd, unitario, valor: new Decimal(qtd).times(unitario).toNumber() }));
  const total = lines.reduce((s, l) => s.plus(l.valor), descarga).toDecimalPlaces(2).toNumber();
  return { descarga: descarga.toNumber(), lines, total };
}

/** Lines saved with a sent charge (`cobrancas.extras`), for showing and reprinting it exactly as sent. */
export function caruplastSavedLines(extras: unknown): CaruplastLine[] {
  return (Array.isArray(extras) ? extras : []).flatMap((e) => {
    if (!e || typeof e !== "object") return [];
    const x = e as Record<string, unknown>;
    const valor = Number(x["valor"]);
    return typeof x["descricao"] === "string" && Number.isFinite(valor) ? [{ descricao: x["descricao"], qtd: Number(x["qtd"] ?? 0), unitario: Number(x["unitario"] ?? 0), valor }] : [];
  });
}

export type CaruplastSheetRow = { nf: string; cliente: string; cidade: string; entrega: string; peso: number; valorNf: number; descarga: number };
export const CARUPLAST_SHEET_HEADERS = ["NF", "Cliente", "Cidade / UF", "Entrega", "Peso (kg)", "Valor NF", "Descarga no depósito"];
export const CARUPLAST_PRINT_COLUMNS = CARUPLAST_SHEET_HEADERS.map((label) => ({ key: label, label }));

export function caruplastSheetBody(rows: CaruplastSheetRow[], lines: CaruplastLine[], total: number, selected = CARUPLAST_SHEET_HEADERS) {
  const sum = (key: "peso" | "valorNf" | "descarga") => rows.reduce((s, r) => s.plus(r[key]), new Decimal(0)).toDecimalPlaces(2).toNumber();
  const t = pickTable(CARUPLAST_SHEET_HEADERS, selected, {
    head: CARUPLAST_SHEET_HEADERS, rows: rows.map((r) => [r.nf, r.cliente, r.cidade, r.entrega, fmtNum(r.peso, 2), fmtBRL(r.valorNf), fmtBRL(r.descarga)]), right: [4, 5, 6],
    totals: ["", "", "", "", fmtNum(sum("peso"), 2), fmtBRL(sum("valorNf")), fmtBRL(sum("descarga"))],
  });
  const tons = new Decimal(sum("peso")).div(1000).toDecimalPlaces(2).toNumber();
  const row = (label: string, detail: string, value: number, strong = false) => `<tr${strong ? ' class="tot"' : ""}><td>${esc(label)}</td><td>${esc(detail)}</td><td class="r">${fmtBRL(value)}</td></tr>`;
  const summary = `<h2>Composição do valor</h2><table style="width:60%"><thead><tr><th>Serviço</th><th>Quantidade × valor</th><th class="r">Valor</th></tr></thead><tbody>
    ${row("Descarga no depósito", `${fmtNum(tons, 2)} t × ${fmtBRL(CARUPLAST_RATES.descargaTonelada)}`, sum("descarga"))}
    ${lines.map((l) => row(l.descricao, `${fmtNum(l.qtd, 0)} × ${fmtBRL(l.unitario)}`, l.valor)).join("")}
    ${row("TOTAL A PAGAR", "", total, true)}</tbody></table>`;
  const banks = `<h2>Dados para pagamento</h2><p>Favorecido: ${esc(COMPANY.nome)} · CNPJ ${esc(COMPANY.cnpj)}</p><table style="width:60%"><thead><tr><th>Banco</th><th>Agência</th><th>Conta corrente</th></tr></thead><tbody>
    ${COMPANY_BANKS.map((b) => `<tr><td>${esc(b.banco)}</td><td>${esc(b.agencia)}</td><td>${esc(b.conta)}</td></tr>`).join("")}</tbody></table><p><b>Chave Pix (CNPJ): ${esc(COMPANY.cnpj)}</b></p>`;
  return tableHtml(t.head, t.rows, t.right, undefined, undefined, t.totals) + summary + banks;
}

export function openCaruplastSheet(fornecedor: string, rows: CaruplastSheetRow[], lines: CaruplastLine[], total: number, selected = CARUPLAST_SHEET_HEADERS, extra: string[] = []) {
  return openReport(`Cobrança de serviços — ${fornecedor}`, [
    `${COMPANY.apresentacao} — ${COMPANY.nome}`, `CNPJ ${COMPANY.cnpj} · ${COMPANY.endereco}`, `${rows.length} nota(s)`, ...extra,
  ], caruplastSheetBody(rows, lines, total, selected));
}
