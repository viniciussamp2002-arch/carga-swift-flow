/** Opens a black-and-white A4 landscape report (same style as Notas Fiscais / Depósito) with a preview before printing. */
import { fitOneLine, groupedNumberWidth } from "./print-fit";

export const esc = (v: unknown) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" } as Record<string, string>)[c]!);

/** Printable width of the A4 landscape report (minus 10mm margins), in CSS px. */
export const REPORT_PAGE_PX = 1040;

/** Widens column `idx` (percent widths) so its longest text fits on one line at a readable size, shrinking the others proportionally. */
export function widenColumn(widths: number[], idx: number, texts: string[], maxPct = 30) {
  const cur = ((widths[idx] ?? 0) / 100) * REPORT_PAGE_PX;
  if (!cur) return widths;
  const want = groupedNumberWidth(texts, cur, (REPORT_PAGE_PX * maxPct) / 100);
  const rest = REPORT_PAGE_PX - cur;
  const shrink = rest > 0 ? (REPORT_PAGE_PX - want) / rest : 1;
  return widths.map((w, i) => (i === idx ? (want / REPORT_PAGE_PX) * 100 : w * shrink));
}

/**
 * widths (percent per column) give every table of a report the same fixed column grid, so stacked tables align.
 * `fit` is the column whose text (grouped NF numbers) shrinks to stay on a single line inside its fixed width.
 */
/** Totals line of a printed table: each total sits under its own column (empty string = no total); the first column without one carries the label. */
export function totalsRowHtml(totals: string[], right: number[] = [], label = "TOTAL") {
  if (!totals.some(Boolean)) return "";
  const at = totals.findIndex((t) => !t);
  return `<tr class="tot">${totals.map((t, i) => `<td${t && right.includes(i) ? ' class="r"' : ""}><b>${esc(t || (i === at ? label : ""))}</b></td>`).join("")}</tr>`;
}

export function tableHtml(head: string[], rows: (string | number)[][], right: number[] = [], widths?: number[], fit?: number, totals?: string[], opts?: { groups?: string[]; merge?: number; compact?: boolean }) {
  const fixed = !opts?.compact && widths?.length === head.length ? widths : undefined;
  const fitPx = fixed && fit != null ? ((fixed[fit] ?? 0) / 100) * REPORT_PAGE_PX - 10 : 0;
  const cell = (v: string | number, i: number, tag: string) => {
    const cls = right.includes(i) ? ' class="r"' : "";
    if (tag === "td" && i === fit && fitPx > 0) {
      const f = fitOneLine(String(v ?? ""), fitPx);
      return `<td${cls} style="font-size:${f.size}px;white-space:${f.wrap ? "normal" : "nowrap"}">${esc(v)}</td>`;
    }
    return `<${tag}${cls}>${esc(v)}</${tag}>`;
  };
  const cols = fixed ? `<colgroup>${fixed.map((w) => `<col style="width:${w.toFixed(2)}%">`).join("")}</colgroup>` : "";
  // `groups` holds one key per row: a thick line separates consecutive runs and the `merge` column prints once per run.
  const groups = opts?.groups?.length === rows.length ? opts.groups : undefined;
  const body = rows.map((r, ri) => {
    const first = !groups || ri === 0 || groups[ri] !== groups[ri - 1];
    let span = 1;
    if (groups && first) while (ri + span < rows.length && groups[ri + span] === groups[ri]) span++;
    const cells = r.map((v, i) => groups && i === opts?.merge ? (first ? `<td class="mg" rowspan="${span}">${esc(v)}</td>` : "") : cell(v, i, "td")).join("");
    return `<tr${groups && first && ri > 0 ? ' class="grp"' : ""}>${cells}</tr>`;
  }).join("");
  return `<table${opts?.compact ? ' class="compact"' : cols ? ' class="fixed"' : ""}>${cols}<thead><tr>${head.map((h, i) => cell(h, i, "th")).join("")}</tr></thead><tbody>${body}${totals?.length === head.length ? totalsRowHtml(totals, right) : ""}</tbody></table>`;
}

/** Total line for a table whose numeric columns come last: the label spans the text columns; with none printed, everything goes on one line. */
export function totalRowHtml(label: string, textCols: number, numbers: { label: string; value: string }[]) {
  if (!textCols) return `<tr><td colspan="${Math.max(numbers.length, 1)}"><b>${esc(label)}${numbers.map((n) => ` | ${esc(n.label)}: ${esc(n.value)}`).join("")}</b></td></tr>`;
  return `<tr><td colspan="${textCols}" class="r"><b>${esc(label)}</b></td>${numbers.map((n) => `<td class="r"><b>${esc(n.value)}</b></td>`).join("")}</tr>`;
}

export function openReport(title: string, meta: string[], body: string): boolean {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page{size:A4 landscape;margin:10mm}*{color:#000!important;background:#fff!important}
    body{font-family:Arial,sans-serif;font-size:10px;margin:0}h1{font-size:14px;margin:0 0 4px}h2{font-size:12px;margin:10px 0 2px}p{margin:2px 0}
    table{border-collapse:collapse;width:100%;margin-top:4px}th,td{border:1px solid #000;padding:2px 4px;text-align:left;vertical-align:top;box-sizing:border-box}
    th{font-weight:bold}.r{text-align:right}table.fixed{table-layout:fixed}table.fixed td,table.fixed th{overflow-wrap:anywhere;word-break:break-word}h2{page-break-after:avoid}thead{display:table-header-group}tr{page-break-inside:avoid}tr.tot td{border-top:2px solid #000;font-size:11px;white-space:nowrap;overflow:visible}tr.grp td{border-top:4px solid #000}td.mg{vertical-align:middle;text-align:center;font-weight:bold;font-size:12px}.bar{margin:6px 0}
    table.compact{width:auto;max-width:100%;table-layout:auto}table.compact th,table.compact td{padding:2px 3px;max-width:180px;overflow-wrap:break-word}table.compact .r{white-space:nowrap}table.compact td.mg{font-size:10px;white-space:nowrap}
    @media print{.bar{display:none}}</style></head><body>
    <div class="bar"><button onclick="window.print()">Imprimir</button> <button onclick="window.close()">Fechar</button></div>
    <h1>Transmerida Operador Logístico — ${esc(title)}</h1><p>Emitido em: ${new Date().toLocaleString("pt-BR")}</p>
    ${meta.map((m) => `<p>${esc(m)}</p>`).join("")}${body}</body></html>`;
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(html); w.document.close(); w.focus();
  return true;
}
