/** Printable "PLANEJAMENTO DE CARGA": operational only, never shows freight and is not the official loading map. */
import type { SupplierName } from "./supplier-display";
import { esc, openReport, tableHtml, widenColumn } from "./print-report";
import { pickTable } from "./print-columns";
import { fmtNum } from "./format";
import { planTotals, planTree, type PlanNote } from "./planning";

export type PrintablePlan = { numero: string; identificacao: string; observacoes: string; sequencia: string[]; notas: PlanNote[] };

export const PLAN_PRINT_COLUMNS = [{ key: "seq", label: "Seq.", w: 5, right: true }, { key: "cidade", label: "Cidade", w: 17 }, { key: "cliente", label: "Cliente", w: 26 }, { key: "fornecedor", label: "Fornecedor", w: 17 },
  { key: "nfs", label: "Notas fiscais", w: 19 }, { key: "peso", label: "Peso (kg)", w: 9, right: true }, { key: "volumes", label: "Volumes", w: 7, right: true }];
const KEYS = PLAN_PRINT_COLUMNS.map((c) => c.key);
const NFS = KEYS.indexOf("nfs");

/** One row per delivery stop (client in a city), in the planned city order: the same flat grid as the Notas Fiscais print. */
export function planRows(p: PrintablePlan, clientName: (n: PlanNote) => string, supplierName: SupplierName = value => value ?? ""): string[][] {
  let seq = 0;
  return planTree(p.notas, p.sequencia, clientName).flatMap((c) => c.clientes.map((cl) => [
    String(++seq), c.key,
    `${cl.nome}${cl.romaneios.length ? ` (Romaneio ${cl.romaneios.join(", ")} — Rancheiro)` : ""}`,
    [...new Set(cl.notas.map(n => supplierName(n.fornecedor, n.cnpj_emissor)).filter(Boolean))].join(", ") || "—",
    cl.notas.map((n) => n.numero).join(", "), fmtNum(cl.peso, 2), fmtNum(cl.volumes),
  ]));
}

/** `columns` limits the printed columns (all when omitted); each total sits under its own column. */
export function planReportHtml(plans: PrintablePlan[], clientName: (n: PlanNote) => string, supplierName: SupplierName = value => value ?? "", columns?: string[]): string {
  return plans.map((p, i) => {
    const t = planTotals(p.notas);
    const rows = planRows(p, clientName, supplierName);
    const table = pickTable(KEYS, columns?.length ? columns : KEYS, {
      head: PLAN_PRINT_COLUMNS.map((c) => c.label), rows, right: PLAN_PRINT_COLUMNS.flatMap((c, at) => (c.right ? [at] : [])),
      widths: PLAN_PRINT_COLUMNS.map((c) => c.w), fit: NFS, totals: KEYS.map((k) => k === "peso" ? fmtNum(t.peso, 2) : k === "volumes" ? fmtNum(t.volumes) : ""),
    });
    const widths = table.widths && table.fit != null ? widenColumn(table.widths, table.fit, table.rows.map((r) => String(r[table.fit!] ?? ""))) : table.widths;
    return `<h2${i ? ' style="page-break-before:always"' : ""}>PLANEJAMENTO DE CARGA Nº ${esc(p.numero)}${p.identificacao ? ` — ${esc(p.identificacao)}` : ""}</h2>
      <p>Cidades: ${t.cidades.length} | Clientes: ${t.clientes} | NFs: ${t.notas}</p>
      ${p.observacoes ? `<p>Observações: ${esc(p.observacoes)}</p>` : ""}
      ${rows.length ? tableHtml(table.head, table.rows, table.right, widths, table.fit, table.totals) : "<p>Planejamento sem notas.</p>"}`;
  }).join("");
}

export function printPlans(plans: PrintablePlan[], clientName: (n: PlanNote) => string, supplierName: SupplierName = value => value ?? "", columns?: string[]): boolean {
  return openReport("PLANEJAMENTO DE CARGA", [`${plans.length} planejamento(s) — documento preliminar, não substitui o mapa oficial de carregamento`], planReportHtml(plans, clientName, supplierName, columns));
}
