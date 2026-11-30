import { COMPANY } from "./company";
import type { Picklist } from "./picklist";

export type PicklistHeader = { transporte: string; fornecedor: string; transportadora: string; motorista: string; placa: string; notas: number; emitidoEm: string };
const qty = (v: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(v);

/** A4 portrait consolidated picklist for an inbound load. Prints quantities only, never monetary values. */
export async function picklistPdf(h: PicklistHeader, p: Picklist) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "portrait", format: "a4" });
  const W = 210, H = 297, m = 10, cw = W - 2 * m;
  const cols = [{ t: "CÓDIGO", w: 30 }, { t: "DESCRIÇÃO DO PRODUTO", w: 100 }, { t: "UN.", w: 14 }, { t: "QUANTIDADE", w: 26 }, { t: "CONF.", w: 20 }];
  let page = 0, y = 0;
  const head = () => {
    page++; doc.setDrawColor(0); doc.setTextColor(0); doc.setLineWidth(0.3);
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.text(`${COMPANY.apresentacao} OPERADOR LOGÍSTICO`, W / 2, 12, { align: "center" });
    doc.setFontSize(15); doc.text("PICKLIST DA CARGA", W / 2, 19, { align: "center" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.text(`Emitido em ${h.emitidoEm}`, W - m, 12, { align: "right" });
    y = 24;
    if (page === 1) {
      const info: [string, string][] = [["TRANSPORTE", h.transporte], ["FORNECEDOR", h.fornecedor], ["TRANSPORTADORA", h.transportadora], ["MOTORISTA", h.motorista], ["PLACA", h.placa], ["NOTAS FISCAIS", String(h.notas)]];
      const half = cw / 2, lw = 30, ih = 6;
      info.forEach(([k, v], j) => {
        const x = m + (j % 2) * half, yy = y + Math.floor(j / 2) * ih;
        doc.setFillColor(225, 225, 225); doc.rect(x, yy, lw, ih, "FD"); doc.rect(x + lw, yy, half - lw, ih);
        doc.setFont("helvetica", "bold"); doc.setFontSize(7); doc.text(k, x + 1.5, yy + 4);
        doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.text(String(doc.splitTextToSize(v || "—", half - lw - 3)[0] ?? ""), x + lw + 1.5, yy + 4);
      });
      y += Math.ceil(info.length / 2) * ih + 4;
    }
    let x = m; doc.setFillColor(225, 225, 225); doc.rect(m, y, cw, 6, "F"); doc.setFont("helvetica", "bold"); doc.setFontSize(7.5);
    cols.forEach((c) => { doc.rect(x, y, c.w, 6); doc.text(c.t, x + c.w / 2, y + 4, { align: "center" }); x += c.w; });
    y += 6;
  };
  head();
  for (const l of p.lines) {
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5);
    const desc = doc.splitTextToSize(l.descricao, cols[1]!.w - 3) as string[];
    const rh = Math.max(6.5, desc.length * 3.8 + 2.7);
    if (y + rh > H - 14) { doc.addPage(); head(); doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); }
    let x = m; cols.forEach((c) => { doc.rect(x, y, c.w, rh); x += c.w; });
    const mid = y + rh / 2 + 1.2;
    doc.text(String(doc.splitTextToSize(l.codigo, cols[0]!.w - 3)[0] ?? ""), m + 1.5, mid);
    doc.text(desc, m + cols[0]!.w + 1.5, y + 4.4);
    doc.text(l.unidade, m + 130 + 7, mid, { align: "center" });
    doc.setFont("helvetica", "bold"); doc.text(qty(l.quantidade), m + 144 + 24.5, mid, { align: "right" });
    doc.rect(m + 170 + 7.5, y + rh / 2 - 2, 4, 4);
    y += rh;
  }
  const extra = 8 + (p.semItens.length ? 10 : 0) + 22;
  if (y + extra > H - 12) { doc.addPage(); head(); }
  y += 5; doc.setFont("helvetica", "bold"); doc.setFontSize(9);
  doc.text(`Produtos: ${p.lines.length}     Total: ${p.totals.map((t) => `${qty(t.quantidade)} ${t.unidade}`).join("   •   ") || "—"}`, m, y);
  if (p.semItens.length) {
    y += 5; doc.setFont("helvetica", "normal"); doc.setFontSize(8);
    const txt = doc.splitTextToSize(`Atenção: NF(s) sem produtos armazenados, fora deste picklist: ${p.semItens.join(", ")}`, cw) as string[];
    doc.text(txt.slice(0, 2), m, y); y += 4;
  }
  y += 18; doc.setFont("helvetica", "normal"); doc.setFontSize(8);
  doc.line(m, y, m + 80, y); doc.text("Conferente", m, y + 4);
  doc.line(W - m - 60, y, W - m, y); doc.text("Data / Hora", W - m - 60, y + 4);
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFontSize(7); doc.text(`Transporte ${h.transporte || "—"}  •  Página ${i}/${pages}`, W - m, H - 6, { align: "right" }); }
  return doc.output("blob");
}
