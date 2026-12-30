import { importGroupKey } from "./nfe-rules";
import { COMPANY, COMPANY_BANKS } from "./company";
import { fmtBRL } from "./format";
import type { UnloadReceipt } from "./note-services";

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

/** Client unloading receipts that cover at least one Itambé note. Itambé unloading is billed apart from freight. */
export function itambeReceipts(noteIds: (string | null | undefined)[], receipts: UnloadReceipt[]) {
  const ids = new Set(noteIds.filter(Boolean));
  return receipts.filter((r) => r.notas.some((n) => ids.has(n)));
}

export type ItambeUnloadLine = { recibo: number; data: string; notas: string; transporte: string; cliente: string; cidade: string; valor: number };

export const itambeUnloadTotal = (lines: { valor: number }[]) => lines.reduce((t, l) => t + Math.round(l.valor * 100), 0) / 100;

const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const ITAMBE_UNLOAD_HEADERS = ["Recibo", "Data da descarga", "Notas fiscais", "Nº transporte", "Cliente", "Cidade / UF", "Valor"];

/** Ready e-mail for the unloading receipts billed apart: plain text for any mail app and HTML so the table pastes as a table. */
/** The unloading charge is only issued with a document number: it identifies the billing to the client. */
export function itambeFaturaError(fatura: string | null | undefined) {
  return (fatura ?? "").trim() === "" ? "Informe o número da fatura" : null;
}

export function itambeUnloadMessage(lines: ItambeUnloadLine[]) {
  const total = fmtBRL(itambeUnloadTotal(lines));
  const cells = (l: ItambeUnloadLine) => [String(l.recibo), l.data, l.notas, l.transporte || "—", l.cliente, l.cidade, fmtBRL(l.valor)];
  const subject = `Cobrança de descarga — ${COMPANY.apresentacao} — ${lines.length} recibo(s) — ${total}`;
  const intro = ["Prezados,", `Segue a cobrança das descargas pagas pela ${COMPANY.apresentacao} nas entregas das notas fiscais da Itambé relacionadas abaixo. Os recibos de descarga seguem em anexo.`];
  const payment = [`Dados para pagamento — ${COMPANY.nome}, CNPJ ${COMPANY.cnpj}`, `Pix (CNPJ): ${COMPANY.cnpj}`, ...COMPANY_BANKS.map((b) => `${b.banco}: agência ${b.agencia}, conta corrente ${b.conta}`)];
  const sign = ["Atenciosamente,", COMPANY.apresentacao, `${COMPANY.telefone} · ${COMPANY.email}`];
  const text = [...intro.flatMap((p) => [p, ""]), ITAMBE_UNLOAD_HEADERS.join(" | "), ...lines.map((l) => cells(l).join(" | ")), `Total: ${total}`, "", ...payment, "", ...sign].join("\n");
  const td = 'style="border:1px solid #999;padding:4px 8px"';
  const html = `${intro.map((p) => `<p>${esc(p)}</p>`).join("")}<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:13px"><thead><tr>${ITAMBE_UNLOAD_HEADERS.map((h) => `<th ${td}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${lines.map((l) => `<tr>${cells(l).map((c, i) => `<td ${td}${i === 6 ? ' align="right"' : ""}>${esc(c)}</td>`).join("")}</tr>`).join("")}<tr><td ${td} colspan="6" align="right"><b>Total</b></td><td ${td} align="right"><b>${esc(total)}</b></td></tr></tbody></table><p>${payment.map(esc).join("<br>")}</p><p>${sign.map(esc).join("<br>")}</p>`;
  return { subject, text, html };
}
