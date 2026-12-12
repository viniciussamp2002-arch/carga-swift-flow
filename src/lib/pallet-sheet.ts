import { COMPANY } from "@/lib/company";
import { fmtBRL, fmtNum } from "@/lib/format";
import { esc } from "@/lib/print-report";
import { palletSheetTotals } from "@/lib/supplier-billing";

export type PalletSheetRow = { cliente: string; cidade: string; nf: string; entrega: string; volumes: number; pallets: number; valorPallet: number; frete: number; descarga: number };
export type PalletSheet = {
  fornecedor: string;
  rows: PalletSheetRow[];
  carrada: number;
  carradas: number;
  pix: { favorecido: string; pix: string; tipo_chave: string } | null;
};

/** The sheet sent to a pallet-billed supplier instead of an invoice: clients, pallets, freights, extras and Pix. */
export function palletSheetHtml(s: PalletSheet, emitidoEm = new Date().toLocaleDateString("pt-BR")): string {
  const t = palletSheetTotals(s.rows, s.carrada);
  const body = s.rows.map((r) => `<tr><td>${esc(r.cliente)}</td><td>${esc(r.cidade)}</td><td>${esc(r.nf)}</td><td>${esc(r.entrega)}</td><td class="r">${fmtNum(r.volumes)}</td><td class="r">${fmtNum(r.pallets, Number.isInteger(r.pallets) ? 0 : 2)}</td><td class="r">${fmtBRL(r.valorPallet)}</td><td class="r">${fmtBRL(r.frete)}</td><td class="r">${r.descarga > 0 ? fmtBRL(r.descarga) : "—"}</td></tr>`).join("");
  const line = (label: string, value: number, strong = false) => `<tr${strong ? ' class="tot"' : ""}><td>${esc(label)}</td><td class="r">${fmtBRL(value)}</td></tr>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Cobrança de frete — ${esc(s.fornecedor)}</title><style>
    @page{size:A4 portrait;margin:12mm}*{color:#000!important;background:#fff!important}
    body{font-family:Arial,sans-serif;font-size:11px;margin:0}h1{font-size:15px;margin:0}h2{font-size:13px;margin:14px 0 4px}p{margin:2px 0}
    table{border-collapse:collapse;width:100%;margin-top:4px}th,td{border:1px solid #000;padding:3px 5px;text-align:left;vertical-align:top}
    .r{text-align:right;white-space:nowrap}tr.tot td{border-top:2px solid #000;font-weight:bold;font-size:12px}table.sum{width:55%;margin-left:auto}
    thead{display:table-header-group}tr{page-break-inside:avoid}.pix{margin-top:14px;border:1px solid #000;padding:6px 8px}.bar{margin:6px 0}
    @media print{.bar{display:none}}</style></head><body>
    <div class="bar"><button onclick="window.print()">Imprimir</button> <button onclick="window.close()">Fechar</button></div>
    <h1>${esc(COMPANY.apresentacao)} — ${esc(COMPANY.nome)}</h1><p>CNPJ ${esc(COMPANY.cnpj)} · ${esc(COMPANY.endereco)}</p>
    <h2>Cobrança de frete — ${esc(s.fornecedor)}</h2><p>Emitido em: ${esc(emitidoEm)}</p>
    <table><thead><tr><th>Cliente</th><th>Cidade / UF</th><th>NF</th><th>Entrega</th><th class="r">Volumes</th><th class="r">Pallets</th><th class="r">Valor do pallet</th><th class="r">Frete</th><th class="r">Descarga no cliente</th></tr></thead>
    <tbody>${body}<tr class="tot"><td colspan="5" class="r">TOTAL</td><td class="r">${fmtNum(t.pallets, Number.isInteger(t.pallets) ? 0 : 2)}</td><td></td><td class="r">${fmtBRL(t.frete)}</td><td class="r">${fmtBRL(t.descarga)}</td></tr></tbody></table>
    <h2>Resumo</h2><table class="sum"><tbody>
    ${line("Frete das entregas", t.frete)}${line("Descarga no cliente", t.descarga)}${line(`Frete indústria → depósito${s.carradas > 1 ? ` (${s.carradas} carradas)` : ""}`, t.carrada)}${line("TOTAL A PAGAR", t.total, true)}
    </tbody></table>
    ${s.pix ? `<div class="pix"><b>Dados para pagamento (Pix)</b><p>Favorecido: ${esc(s.pix.favorecido)}</p><p>Chave Pix (${esc(s.pix.tipo_chave)}): ${esc(s.pix.pix)}</p></div>` : ""}
    </body></html>`;
}

export function openPalletSheet(s: PalletSheet): boolean {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(palletSheetHtml(s)); w.document.close(); w.focus();
  return true;
}
