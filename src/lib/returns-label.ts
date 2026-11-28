import { COMPANY } from "./company";

export type PalletLabel = { pallet: string; controle: string; nfDevolucao: string; nfOrigem: string; fornecedor: string; cliente: string; motorista: string; recebimento: string; local: string };

/** Pallet label modelled on the Transmerida template: white page, huge DEVOLUÇÃO, NFs and pallet box, product list below. */
export async function returnPalletPdf(h: PalletLabel, allRows: string[][], format: "a4" | "a5" | "label", total = 1, perPallet?: { pallet: string; rows: string[][] }[]) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", format: format === "label" ? [100, 150] : format });
  const count = perPallet?.length || Math.max(1, Math.floor(total));
  for (let n = 1; n <= count; n++) {
    if (n > 1) doc.addPage();
    const page = perPallet?.[n - 1];
    const rows = page?.rows ?? allRows;
    const pallet = page?.pallet ?? (count > 1 || !h.pallet ? `${String(n).padStart(2, "0")}/${String(count).padStart(2, "0")}` : h.pallet);
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    const k = W / 297, m = 8 * k, ix = m + 8 * k, iw = W - 2 * ix;
    const fit = (s: string, size: number, max: number) => { let f = size; doc.setFontSize(f); while (f > 6 && doc.getTextWidth(s) > max) { f -= 0.5; doc.setFontSize(f); } };
    doc.setTextColor(0, 0, 0); doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(1.4 * k); doc.rect(m, m, W - 2 * m, H - 2 * m);
    doc.setFont("helvetica", "bold"); doc.setFontSize(13 * k); doc.setCharSpace(1.2 * k);
    doc.text(COMPANY.apresentacao, W / 2, m + 11 * k, { align: "center" }); doc.setCharSpace(0);
    fit("DEVOLUÇÃO", 110 * k, iw); doc.text("DEVOLUÇÃO", W / 2, m + 46 * k, { align: "center" });
    let y = m + 54 * k; doc.setLineWidth(0.6 * k); doc.line(ix, y, W - ix, y);
    // NFs + pallet box
    const boxW = 72 * k, boxH = 32 * k, colW = (iw - boxW - 6 * k) / 2;
    doc.setFont("helvetica", "normal"); doc.setFontSize(12 * k);
    doc.text("NOTA DE DEVOLUÇÃO", ix, y + 11 * k); doc.text("NOTA DE ORIGEM", ix + colW, y + 11 * k);
    doc.setFont("helvetica", "bold"); fit(h.nfDevolucao || "—", 40 * k, colW - 4 * k); doc.text(h.nfDevolucao || "—", ix, y + 29 * k);
    fit(h.nfOrigem || "—", 40 * k, colW - 4 * k); doc.text(h.nfOrigem || "—", ix + colW, y + 29 * k);
    doc.setFillColor(0, 0, 0); doc.rect(W - ix - boxW, y + 5 * k, boxW, boxH, "F");
    doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "normal"); doc.setFontSize(12 * k); doc.text("PALLET", W - ix - boxW / 2, y + 13 * k, { align: "center" });
    doc.setFont("helvetica", "bold"); doc.setFontSize(36 * k); doc.text(pallet, W - ix - boxW / 2, y + 30 * k, { align: "center" }); doc.setTextColor(0, 0, 0);
    y += 42 * k; doc.line(ix, y, W - ix, y);
    // parties
    const half = iw / 2;
    const field = (label: string, value: string, x: number, yy: number, size: number, bold: boolean) => {
      doc.setFont("helvetica", "bold"); doc.setFontSize(11 * k); doc.text(label, x, yy);
      doc.setFont("helvetica", bold ? "bold" : "normal"); fit(value || "—", size * k, half - 6 * k); doc.text(value || "—", x, yy + 10 * k);
    };
    field("FORNECEDOR", h.fornecedor, ix, y + 9 * k, 22, true); field("CLIENTE", h.cliente, ix + half, y + 9 * k, 22, true);
    field("MOTORISTA", h.motorista, ix, y + 31 * k, 17, false); field("DATA DE RECEBIMENTO", h.recebimento, ix + half, y + 31 * k, 17, false);
    y += 48 * k;
    // products
    doc.setFillColor(235, 235, 235); doc.rect(ix, y, iw, 9 * k, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(11 * k); doc.text("PRODUTOS DESTE PALLET", ix + 2 * k, y + 6.3 * k);
    y += 15 * k;
    const cx = [0, 0.13, 0.52, 0.64, 0.76, 0.88].map((f) => ix + f * iw);
    ["CÓDIGO", "PRODUTO", "QTD.", "LOTE", "VALIDADE", "CLASSIF."].forEach((t, i) => doc.text(t, cx[i]! + 1 * k, y));
    y += 2 * k; doc.setLineWidth(0.4 * k); doc.line(ix, y, W - ix, y); y += 6 * k;
    doc.setFont("helvetica", "normal"); doc.setFontSize(10.5 * k);
    const bottom = H - m - 9 * k; let shown = 0;
    for (const r of rows) {
      if (y > bottom - 2 * k) break;
      const val = r[6] ? r[6].split("-").reverse().join("/") : "—";
      [r[0] || "—", r[1] || "—", `${Number(r[2]).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${r[3] ?? ""}`, r[5] || "—", val, r[4] || "—"].forEach((c, i) => {
        const w = (cx[i + 1] ?? W - ix) - cx[i]! - 2 * k; doc.text(doc.splitTextToSize(c, w)[0] ?? "", cx[i]! + 1 * k, y);
      });
      y += 6 * k; shown++;
    }
    if (shown < rows.length) { doc.setFont("helvetica", "bold"); doc.text(`+ ${rows.length - shown} produto(s) — ver relação completa`, ix + 1 * k, y); }
    doc.setLineWidth(0.4 * k); doc.line(ix, H - m - 7 * k, W - ix, H - m - 7 * k);
    doc.setFont("helvetica", "bold"); doc.setFontSize(8 * k);
    doc.text(`ESTOQUE DE DEVOLUÇÕES — CONTROLE INTERNO${h.controle ? `  •  ${h.controle}` : ""}${h.local ? `  •  ${h.local}` : ""}`, W / 2, H - m - 2.5 * k, { align: "center" });
  }
  return doc.output("blob");
}

export type PickupHeader = { coleta: string; fornecedor: string; motorista: string; placa: string; conferente: string; data: string; observacoes: string };
export type PickupItem = { nfDev: string; nfOrig: string; codigo: string; produto: string; lote: string; validade: string; classif: string; quantidade: number; unidade: string };

/** A4 pickup receipt for supplier collection; printing only, no stock movement. */
export async function pickupReceiptPdf(h: PickupHeader, items: PickupItem[], totals: string) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "portrait", format: "a4" });
  const W = 210, H = 297, m = 12;
  doc.setTextColor(0, 0, 0);
  const head = () => {
    doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.text("TRANSMERIDA OPERADOR LOGÍSTICO", W / 2, 14, { align: "center" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5);
    doc.text(`${COMPANY.nome} • CNPJ: ${COMPANY.cnpj}`, W / 2, 19, { align: "center" }); doc.text(COMPANY.endereco, W / 2, 23, { align: "center" });
    doc.setLineWidth(0.2); doc.line(m, 26, W - m, 26);
  };
  head();
  doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.text("COMPROVANTE DE COLETA DE DEVOLUÇÕES", W / 2, 35, { align: "center" });
  const kv = (k: string, v: string, x: number, y: number) => { doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.text(`${k}:`, x, y); const w = doc.getTextWidth(`${k}: `); doc.setFont("helvetica", "normal"); doc.text(v || "—", x + w, y); };
  const c2 = W / 2 + 6;
  kv("Fornecedor", h.fornecedor, m, 45); kv("Data", h.data, c2, 45);
  kv("Motorista", h.motorista, m, 52); kv("Placa", h.placa, c2, 52);
  kv("Conferente", h.conferente, m, 59); kv("Coleta", `Nº ${h.coleta}`, c2, 59);
  doc.line(m, 64, W - m, 64);
  const devs = [...new Set(items.map((i) => i.nfDev).filter(Boolean))].join(", ");
  const origs = [...new Set(items.map((i) => i.nfOrig).filter(Boolean))].join(", ");
  doc.setFontSize(10.5); doc.setFont("helvetica", "bold"); doc.text("Notas de devolução:", m, 71); doc.setFont("helvetica", "normal"); doc.text(doc.splitTextToSize(devs || "—", W - 2 * m - 40), m + 40, 71);
  doc.setFont("helvetica", "bold"); doc.text("Notas de origem:", m, 77); doc.setFont("helvetica", "normal"); doc.text(doc.splitTextToSize(origs || "—", W - 2 * m - 40), m + 40, 77);
  const cols = [{ t: "NF Dev.", w: 17 }, { t: "NF Orig.", w: 17 }, { t: "Código", w: 18 }, { t: "Produto", w: 52 }, { t: "Lote", w: 18 }, { t: "Validade", w: 18 }, { t: "Classif.", w: 20 }, { t: "Qtd.", w: 26 }];
  let y = 84;
  const th = () => { let x = m; doc.setFont("helvetica", "bold"); doc.setFontSize(8); cols.forEach((c) => { doc.text(c.t, x + 1, y); x += c.w; }); y += 2; doc.line(m, y, W - m, y); y += 4.5; doc.setFont("helvetica", "normal"); };
  th();
  for (const i of items) {
    const cells = [i.nfDev, i.nfOrig, i.codigo, i.produto, i.lote || "—", i.validade ? i.validade.split("-").reverse().join("/") : "—", i.classif, `${i.quantidade.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${i.unidade}`].map((c, j) => doc.splitTextToSize(c || "—", cols[j]!.w - 2) as string[]);
    const rh = Math.max(...cells.map((c) => c.length)) * 3.6 + 2;
    if (y + rh > H - 60) { doc.addPage(); head(); y = 34; th(); }
    let x = m; cells.forEach((c, j) => { doc.text(c, x + 1, y); x += cols[j]!.w; });
    y += rh - 2; doc.setDrawColor(200); doc.line(m, y - 1.5, W - m, y - 1.5); doc.setDrawColor(0); y += 2.5;
  }
  if (y > H - 70) { doc.addPage(); head(); y = 34; }
  y += 4; doc.setFont("helvetica", "bold"); doc.setFontSize(11.5); doc.text(`Total coletado: ${totals}`, m, y);
  y += 8; doc.setFont("helvetica", "normal"); doc.setFontSize(10);
  if (h.observacoes) { const o = doc.splitTextToSize(`Observações: ${h.observacoes}`, W - 2 * m); doc.text(o, m, y); y += o.length * 5 + 2; }
  doc.text(doc.splitTextToSize("Declaro ter recebido as mercadorias relacionadas neste documento, conforme as quantidades discriminadas.", W - 2 * m), m, y);
  const sy = H - 30; doc.setDrawColor(150);
  doc.line(m, sy, W / 2 - 5, sy); doc.line(W / 2 + 5, sy, W - m, sy); doc.setDrawColor(0);
  doc.setFontSize(9.5); doc.text("Assinatura do motorista", (m + W / 2 - 5) / 2, sy + 6, { align: "center" }); doc.text("Assinatura do conferente", (W / 2 + 5 + W - m) / 2, sy + 6, { align: "center" });
  return doc.output("blob");
}

/** Collection term listing selected stock items for a future pickup; printing only, no stock movement. */
export async function collectionTermPdf(rows: string[][]) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", format: "a4" });
  const W = doc.internal.pageSize.getWidth(); const H = doc.internal.pageSize.getHeight();
  const cols = ["NF dev.", "NF origem", "Fornecedor", "Produto", "Lote", "Validade", "Qtd", "Un."];
  const widths = [22, 22, 50, 95, 25, 22, 22, 15];
  let y = 14;
  const header = () => {
    doc.setFont("helvetica", "bold"); doc.setFontSize(16); doc.text("TERMO DE COLETA — DEVOLUÇÕES", 10, y);
    doc.setFontSize(9); doc.setFont("helvetica", "normal"); doc.text(`${COMPANY.apresentacao} • Emitido em ${new Date().toLocaleString("pt-BR")}`, 10, y + 6);
    y += 12; let x = 10; doc.setFont("helvetica", "bold");
    cols.forEach((c, i) => { doc.rect(x, y, widths[i]!, 7); doc.text(c, x + 1.5, y + 5); x += widths[i]!; }); y += 7; doc.setFont("helvetica", "normal");
  };
  header();
  for (const r of rows) {
    const cells = r.map((c, i) => doc.splitTextToSize(c, widths[i]! - 3) as string[]);
    const h = Math.max(...cells.map(c => c.length)) * 4 + 3;
    if (y + h > H - 40) { doc.addPage(); y = 14; header(); }
    let x = 10; cells.forEach((c, i) => { doc.rect(x, y, widths[i]!, h); doc.text(c, x + 1.5, y + 4.5); x += widths[i]!; }); y += h;
  }
  doc.setFont("helvetica", "bold"); doc.text(`Total de itens: ${rows.length}`, 10, y + 7);
  y = Math.max(y + 25, H - 28);
  doc.setFont("helvetica", "normal");
  doc.line(15, y, 125, y); doc.text("Entregue por (Transmerida) — nome, assinatura e data", 15, y + 5);
  doc.line(W - 125, y, W - 15, y); doc.text("Retirado por — nome, documento, placa e assinatura", W - 125, y + 5);
  return doc.output("blob");
}
