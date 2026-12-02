/** Printable "PLANEJAMENTO DE CARGA": operational only, never shows freight and is not the official loading map. */
import type { SupplierName } from "./supplier-display";
import { esc, openReport } from "./print-report";
import { fmtNum } from "./format";
import { planTotals, planTree, type PlanNote } from "./planning";

export type PrintablePlan = { numero: string; identificacao: string; observacoes: string; sequencia: string[]; notas: PlanNote[] };

export function planReportHtml(plans: PrintablePlan[], clientName: (n: PlanNote) => string, supplierName: SupplierName = value => value ?? ""): string {
  return plans.map((p, i) => {
    const t = planTotals(p.notas);
    const rows = planTree(p.notas, p.sequencia, clientName).map((c) => `
      <tr><th colspan="5">${esc(c.key)}</th></tr>
      ${c.clientes.map((cl) => `<tr><td>${esc(cl.nome)}${cl.romaneios.length ? ` <b>(Romaneio ${esc(cl.romaneios.join(", "))} — Rancheiro)</b>` : ""}</td><td>${esc([...new Set(cl.notas.map(n => supplierName(n.fornecedor, n.cnpj_emissor)).filter(Boolean))].join(", ") || "—")}</td><td>${esc(cl.notas.map((n) => n.numero).join(", "))}</td><td class="r">${fmtNum(cl.peso, 3)}</td><td class="r">${fmtNum(cl.volumes)}</td></tr>`).join("")}
      <tr><td colspan="3" class="r"><b>Subtotal ${esc(c.key)} — ${c.notas} NF(s)</b></td><td class="r"><b>${fmtNum(c.peso, 3)}</b></td><td class="r"><b>${fmtNum(c.volumes)}</b></td></tr>`).join("");
    return `<h2${i ? ' style="page-break-before:always"' : ""}>PLANEJAMENTO DE CARGA Nº ${esc(p.numero)}${p.identificacao ? ` — ${esc(p.identificacao)}` : ""}</h2>
      <p>Cidades: ${t.cidades.length} | Clientes: ${t.clientes} | Notas fiscais: ${t.notas} | Peso total: ${fmtNum(t.peso, 3)} kg | Volumes totais: ${fmtNum(t.volumes)}</p>
      ${p.observacoes ? `<p>Observações: ${esc(p.observacoes)}</p>` : ""}
      <table class="fixed"><colgroup><col style="width:30%"><col style="width:20%"><col style="width:30%"><col style="width:11%"><col style="width:9%"></colgroup>
      <thead><tr><th>Cliente</th><th>Fornecedor</th><th>Notas fiscais</th><th class="r">Peso (kg)</th><th class="r">Volumes</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="5">Planejamento sem notas.</td></tr>'}
      <tr><td colspan="3" class="r"><b>TOTAL DO PLANEJAMENTO ${esc(p.numero)}</b></td><td class="r"><b>${fmtNum(t.peso, 3)}</b></td><td class="r"><b>${fmtNum(t.volumes)}</b></td></tr></tbody></table>
      <p>Documento preliminar para análise da composição das carradas. Não substitui o mapa oficial de carregamento.</p>`;
  }).join("");
}

export function printPlans(plans: PrintablePlan[], clientName: (n: PlanNote) => string, supplierName: SupplierName = value => value ?? ""): boolean {
  return openReport("PLANEJAMENTO DE CARGA", [`${plans.length} planejamento(s)`], planReportHtml(plans, clientName, supplierName));
}
