/** Printable "PLANEJAMENTO DE CARGA": operational only, never shows freight and is not the official loading map. */
import type { SupplierName } from "./supplier-display";
import { esc, openReport, totalRowHtml } from "./print-report";
import { fmtNum } from "./format";
import { planTotals, planTree, type PlanNote } from "./planning";

export type PrintablePlan = { numero: string; identificacao: string; observacoes: string; sequencia: string[]; notas: PlanNote[] };

export const PLAN_PRINT_COLUMNS = [{ key: "cliente", label: "Cliente", w: 30 }, { key: "fornecedor", label: "Fornecedor", w: 20 }, { key: "nfs", label: "Notas fiscais", w: 30 }, { key: "peso", label: "Peso (kg)", w: 11, right: true }, { key: "volumes", label: "Volumes", w: 9, right: true }];

/** `columns` limits the printed columns (all when omitted); city headings, subtotals and totals always stay. */
export function planReportHtml(plans: PrintablePlan[], clientName: (n: PlanNote) => string, supplierName: SupplierName = value => value ?? "", columns?: string[]): string {
  const picked = PLAN_PRINT_COLUMNS.filter((c) => columns?.includes(c.key));
  const cols = picked.length ? picked : PLAN_PRINT_COLUMNS;
  const width = cols.reduce((a, c) => a + c.w, 0);
  const text = cols.filter((c) => !c.right).length;
  const nums = (peso: number, volumes: number) => cols.filter((c) => c.right).map((c) => ({ label: c.label, value: c.key === "peso" ? fmtNum(peso, 2) : fmtNum(volumes) }));
  return plans.map((p, i) => {
    const t = planTotals(p.notas);
    const rows = planTree(p.notas, p.sequencia, clientName).map((c) => `
      <tr><th colspan="${cols.length}">${esc(c.key)}</th></tr>
      ${c.clientes.map((cl) => { const cell: Record<string, string> = {
        cliente: `${esc(cl.nome)}${cl.romaneios.length ? ` <b>(Romaneio ${esc(cl.romaneios.join(", "))} — Rancheiro)</b>` : ""}`,
        fornecedor: esc([...new Set(cl.notas.map(n => supplierName(n.fornecedor, n.cnpj_emissor)).filter(Boolean))].join(", ") || "—"),
        nfs: esc(cl.notas.map((n) => n.numero).join(", ")), peso: fmtNum(cl.peso, 2), volumes: fmtNum(cl.volumes) };
        return `<tr>${cols.map((col) => `<td${col.right ? ' class="r"' : ""}>${cell[col.key]}</td>`).join("")}</tr>`; }).join("")}
      ${totalRowHtml(`Subtotal ${c.key} — ${c.notas} NF(s)`, text, nums(c.peso, c.volumes))}`).join("");
    return `<h2${i ? ' style="page-break-before:always"' : ""}>PLANEJAMENTO DE CARGA Nº ${esc(p.numero)}${p.identificacao ? ` — ${esc(p.identificacao)}` : ""}</h2>
      <p>Cidades: ${t.cidades.length} | Clientes: ${t.clientes} | Notas fiscais: ${t.notas} | Peso total: ${fmtNum(t.peso, 2)} kg | Volumes totais: ${fmtNum(t.volumes)}</p>
      ${p.observacoes ? `<p>Observações: ${esc(p.observacoes)}</p>` : ""}
      <table class="fixed"><colgroup>${cols.map((c) => `<col style="width:${((c.w / width) * 100).toFixed(2)}%">`).join("")}</colgroup>
      <thead><tr>${cols.map((c) => `<th${c.right ? ' class="r"' : ""}>${esc(c.label)}</th>`).join("")}</tr></thead>
      <tbody>${rows || `<tr><td colspan="${cols.length}">Planejamento sem notas.</td></tr>`}
      ${totalRowHtml(`TOTAL DO PLANEJAMENTO ${p.numero}`, text, nums(t.peso, t.volumes))}</tbody></table>
      <p>Documento preliminar para análise da composição das carradas. Não substitui o mapa oficial de carregamento.</p>`;
  }).join("");
}

export function printPlans(plans: PrintablePlan[], clientName: (n: PlanNote) => string, supplierName: SupplierName = value => value ?? "", columns?: string[]): boolean {
  return openReport("PLANEJAMENTO DE CARGA", [`${plans.length} planejamento(s)`], planReportHtml(plans, clientName, supplierName, columns));
}
