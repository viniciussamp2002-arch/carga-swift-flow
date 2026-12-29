import { fmtBRL, fmtNum } from "@/lib/format";
import { palletLineTotal, palletSheetTotals } from "@/lib/supplier-billing";
import { openSupplierDocument, supplierDocumentHtml, supplierTableHtml, type SupplierDocument, type SupplierDocumentParty } from "./supplier-document";

export type PalletSheetRow = { cliente: string; cidade: string; nf: string; entrega: string; volumes: number; pallets: number; valorPallet: number; frete: number; descarga: number };
export type PalletSheet = {
  fornecedor: SupplierDocumentParty;
  rows: PalletSheetRow[];
  carrada: number;
  carradas: number;
};

function documentOptions(s: PalletSheet, emitidoEm?: string): SupplierDocument {
  const t = palletSheetTotals(s.rows, s.carrada);
  const industry = `<table class="section"><tbody><tr><td class="caption" colspan="2">FRETE INDUSTRIA PARA O DEPÓSITO</td><td class="r">${fmtBRL(t.carrada)}</td></tr><tr><td></td><td class="caption"><b>TOTAL</b></td><td class="r caption"><b>${fmtBRL(t.carrada)}</b></td></tr></tbody></table>`;
  const head = ["CLIENTE", "NF", "PALLETS", "VLR P/ PALLET", "DESCARGA NO CLIENTE", "VLR. FRETE"];
  const rows = s.rows.map((r) => [r.cliente, r.nf, fmtNum(r.pallets, Number.isInteger(r.pallets) ? 0 : 2), fmtBRL(r.valorPallet), r.descarga > 0 ? fmtBRL(r.descarga) : "—", fmtBRL(palletLineTotal(r.frete, r.descarga))]);
  const totals = ["SUB TOTAL", "", fmtNum(t.pallets, Number.isInteger(t.pallets) ? 0 : 2), "", fmtBRL(t.descarga), fmtBRL(palletLineTotal(t.frete, t.descarga))];
  const deliveries = supplierTableHtml("ENTREGA NA LOJA", head, rows, [2, 3, 4, 5], totals);
  const grand = `<table class="grand"><tbody><tr><td>TOTAL</td><td>${fmtBRL(t.total)}</td></tr></tbody></table>`;
  return { title: "ORÇAMENTO DE FRETE", fornecedor: s.fornecedor, total: t.total, body: industry + deliveries + grand, ...(emitidoEm ? { emitidoEm } : {}) };
}

/** The sheet sent to JM-Cajuína: the layout follows the supplied model and freight includes unloading. */
export function palletSheetHtml(s: PalletSheet, emitidoEm = new Date().toLocaleDateString("pt-BR")): string {
  return supplierDocumentHtml(documentOptions(s, emitidoEm));
}

export function openPalletSheet(s: PalletSheet): boolean {
  return openSupplierDocument(documentOptions(s));
}
