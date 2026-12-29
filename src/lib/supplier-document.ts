import { COMPANY, COMPANY_BANKS } from "./company";
import { fmtBRL } from "./format";
import { esc } from "./print-report";
import transmeridaLogo from "@/assets/transmerida-logo.jpg.asset.json";
import bancoDoBrasilLogo from "@/assets/banco-do-brasil-logo.jpg.asset.json";
import bradescoLogo from "@/assets/bradesco-logo.jpg.asset.json";
import bancoDoNordesteLogo from "@/assets/banco-do-nordeste-logo.jpg.asset.json";

/** Supplier details printed in the client box; missing fields stay blank instead of being invented. */
export type SupplierDocumentParty = {
  nome: string;
  cnpj?: string | null;
  endereco?: string | null;
  contatos?: string | null;
  cidade?: string | null;
  uf?: string | null;
};

export type SupplierDocument = {
  title: string;
  fornecedor: SupplierDocumentParty;
  total: number;
  body: string;
  emitidoEm?: string;
  numero?: string | null;
};

const logos: Record<string, string> = {
  "Banco do Brasil": bancoDoBrasilLogo.url,
  Bradesco: bradescoLogo.url,
  "Banco do Nordeste": bancoDoNordesteLogo.url,
};

function assetUrl(url: string): string {
  return typeof window === "undefined" ? url : new URL(url, window.location.origin).toString();
}

function partyAddress(party: SupplierDocumentParty): string {
  if (party.endereco?.trim()) return party.endereco;
  return [party.cidade, party.uf].filter(Boolean).join("/");
}

/** A bordered table with the yellow section caption used by the supplier charge models. */
export function supplierTableHtml(caption: string, head: string[], rows: (string | number)[][], right: number[] = [], totals?: string[]): string {
  const cell = (value: string | number, index: number, tag: "th" | "td") => `<${tag}${right.includes(index) ? ' class="r"' : ""}>${esc(value)}</${tag}>`;
  const body = rows.map((row) => `<tr>${row.map((value, index) => cell(value, index, "td")).join("")}</tr>`).join("");
  const total = totals?.length === head.length ? `<tr class="tot">${totals.map((value, index) => `<td${right.includes(index) ? ' class="r"' : ""}><b>${esc(value)}</b></td>`).join("")}</tr>` : "";
  return `<table class="section"><thead><tr><th class="caption" colspan="${head.length}">${esc(caption)}</th></tr><tr>${head.map((value, index) => cell(value, index, "th")).join("")}</tr></thead><tbody>${body}${total}</tbody></table>`;
}

/** Shared A4 portrait document for supplier charges, following the supplied Transmerida models. */
export function supplierDocumentHtml(s: SupplierDocument): string {
  const emitidoEm = s.emitidoEm ?? new Date().toLocaleDateString("pt-BR");
  const party = s.fornecedor;
  const clientRows = [
    ["Cliente", party.nome],
    ["Endereço", partyAddress(party)],
    ["Telefone", party.contatos ?? ""],
    ["E-mail", ""],
    ["CPF / CNPJ", party.cnpj ?? ""],
  ].map(([label, value]) => `<tr><th>${esc(label)}</th><td>${esc(value)}</td></tr>`).join("");
  const banks = COMPANY_BANKS.map((bank) => {
    const logo = logos[bank.banco];
    const className = bank.banco === "Banco do Brasil" ? "bb" : bank.banco === "Bradesco" ? "bradesco" : "nordeste";
    return `<div class="bank ${className}">${logo ? `<img src="${esc(assetUrl(logo))}" alt="${esc(bank.banco)}">` : `<strong>${esc(bank.banco)}</strong>`}<p>Agência: ${esc(bank.agencia)}</p><p>Conta Corrente: ${esc(bank.conta)}</p>${bank.banco === "Banco do Brasil" ? `<p>Chave PIX: ${esc(COMPANY.cnpj)} (CNPJ)</p>` : ""}</div>`;
  }).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(s.title)} — ${esc(party.nome)}</title><style>
    @page{size:A4 portrait;margin:12mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;font-size:11px;color:#000;background:#fff;margin:0;print-color-adjust:exact}
    .bar{margin:6px 0}.brand{display:flex;align-items:center;gap:24px;margin-bottom:22px}.brand img{width:46mm;height:auto}.brand h1{font-size:30px;font-weight:400;margin:0}
    .top{display:grid;grid-template-columns:1.2fr 1fr;gap:18mm;align-items:start}.company{border:1px solid #000;padding:6px;line-height:1.35}.company p{margin:0}
    .meta{width:100%;border-collapse:collapse}.meta td{border:1px solid #000;padding:4px}.meta td:first-child{font-weight:bold;width:52%}.meta td:last-child{text-align:right}.meta .value{background:#2e75ff}
    .payment{border:1px solid #000;text-align:center;margin-top:10px}.payment b{display:block;border-bottom:1px solid #000;padding:4px}.payment span{display:block;padding:4px}
    .client{width:100%;border-collapse:collapse;margin-top:24px}.client th,.client td{border:1px solid #000;padding:4px;text-align:left;vertical-align:top}.client th{width:28mm}
    .section{width:100%;border-collapse:collapse;margin-top:24px}.section th,.section td{border:1px solid #000;padding:4px;text-align:left;vertical-align:top}.section .caption{background:#ffff00;text-align:center;font-size:15px;font-weight:400}.section .r{text-align:right;white-space:nowrap}.section .tot td{background:#ffff00;font-weight:bold}.section thead{display:table-header-group}.section tr{page-break-inside:avoid}
    .grand{width:42%;margin-left:auto;border-collapse:collapse;margin-top:24px}.grand td{border:1px solid #000;padding:5px}.grand td:first-child{background:#ffff00;font-weight:bold;text-align:center}.grand td:last-child{text-align:right;font-weight:bold;white-space:nowrap}
    .banks{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:26px}.bank{border:1px solid #000;padding:10px 6px;text-align:center;min-height:40mm}.bank img{display:block;margin:0 auto 8px;max-width:92%;max-height:18mm;object-fit:contain}.bank p{margin:3px 0;font-weight:bold}.bank.bb{background:#ffff00}.bank.bradesco{background:#d9d9d9}.bank.nordeste{background:#f2f2f2}
    .signatures{display:grid;grid-template-columns:1fr 1fr;gap:20mm;margin-top:24mm;text-align:center}.signature{border-top:1px solid #000;padding-top:4px}.signature b{display:block}.signature span{font-size:10px}
    @media print{.bar{display:none}}</style></head><body>
    <div class="bar"><button onclick="window.print()">Imprimir</button> <button onclick="window.close()">Fechar</button></div>
    <div class="brand"><img src="${esc(assetUrl(transmeridaLogo.url))}" alt="Transmerida"><h1>${esc(s.title)}</h1></div>
    <div class="top"><div class="company"><p>${esc(COMPANY.nome)}</p><p>${esc(COMPANY.cnpj)}</p><p>${esc(COMPANY.endereco)}</p><p>EMAIL: ${esc(COMPANY.email)}</p><p>${esc(COMPANY.telefone)}</p></div><div><table class="meta"><tbody>
      <tr><td>Data</td><td>${esc(emitidoEm)}</td></tr><tr><td>Nº do orçamento</td><td>${esc(s.numero ?? "")}</td></tr><tr><td>Valor total</td><td class="value">${fmtBRL(s.total)}</td></tr><tr><td>Válido até</td><td></td></tr><tr><td>Prazo de entrega</td><td></td></tr>
    </tbody></table><div class="payment"><b>Opções de pagamento</b><span>Pix ou transferência bancária</span></div></div></div>
    <table class="client"><tbody>${clientRows}</tbody></table>
    ${s.body}
    <div class="banks">${banks}</div>
    <div class="signatures"><div class="signature"><b>TRANSMERIDA</b><span>Diretor</span></div><div class="signature"><b>${esc(party.nome)}</b><span>Diretor</span></div></div>
    </body></html>`;
}

export function openSupplierDocument(s: SupplierDocument): boolean {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(supplierDocumentHtml(s));
  w.document.close();
  w.focus();
  return true;
}
