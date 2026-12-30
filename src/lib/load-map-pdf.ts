import { COMPANY } from "./company";
import { fmtNum } from "./format";
import { fitMapCell, mapLinesPerPage, type MapLines, type MapOccurrence, type MapRow } from "./load-map";

export type MapHeader = { carga: string; motorista: string; placa: string; data: string; conferente?: string; doca?: string };

/** A4 landscape loading map modelled on Transmerida's paper form. No freight values are printed. */
/** `occs` are the load's open occurrences: they fill the occurrences box, which grows (taking room from the truck sketch) and shrinks its font so nothing is cut. */
export async function loadMapPdf(h: MapHeader, rows: MapRow[], lines: MapLines, occs: MapOccurrence[] = []) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", format: "a4" });
  const W = 297, H = 210, m = 8, cw = W - 2 * m;
  const per = mapLinesPerPage(lines, rows.length);
  const pages = Math.max(1, Math.ceil(rows.length / per));
  const cols = [{ t: "SEQ.", w: 14 }, { t: "CIDADE / CLIENTE / NOTAS FISCAIS", w: 122 }, { t: "FORNECEDOR", w: 50 }, { t: "PESO", w: 26 }, { t: "VOL.", w: 20 }, { t: "VLR. UNIT.", w: 24 }, { t: "TOTAL", w: 25 }];
  const gray = () => doc.setFillColor(225, 225, 225);
  const totPeso = rows.reduce((s, r) => s + r.peso, 0), totVol = rows.reduce((s, r) => s + r.volumes, 0);
  doc.setDrawColor(0); doc.setTextColor(0);
  for (let p = 0; p < pages; p++) {
    if (p) doc.addPage();
    doc.setLineWidth(0.3);
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.text("TRANSMERIDA OPERADOR LOGÍSTICO", W / 2, 11, { align: "center" });
    doc.setFontSize(16); doc.text("MAPA DE CARREGAMENTO", W / 2, 18, { align: "center" });
    doc.setFontSize(8); doc.setFont("helvetica", "normal");
    doc.text(`Carga Nº ${h.carga}${pages > 1 ? `  •  Página ${p + 1}/${pages}` : ""}`, W - m, 18, { align: "right" });
    // table
    let y = 21; const tableH = 98; const rh = Math.min(8, tableH / (per + 2));
    let x = m; gray(); doc.rect(m, y, cw, rh, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(7.5);
    cols.forEach((c) => { doc.rect(x, y, c.w, rh); doc.text(c.t, x + c.w / 2, y + rh / 2 + 1.2, { align: "center" }); x += c.w; });
    const base = Math.min(8, rh * 1.9);
    const split = (t: string, size: number, w: number): string[] => { doc.setFontSize(size); return doc.splitTextToSize(t, w) as string[]; };
    y += rh; doc.setFont("helvetica", "normal"); doc.setFontSize(base);
    for (let i = 0; i < per; i++) {
      const r = rows[p * per + i]; x = m;
      const cells = [String(p * per + i + 1).padStart(2, "0"), r?.destino ?? "", r?.fornecedor ?? "", r ? fmtNum(r.peso, 2) : "", r ? fmtNum(r.volumes) : "", r?.valor_unit != null ? fmtNum(r.valor_unit, 2) : "", r?.valor_unit != null ? fmtNum(r.valor_unit * r.volumes, 2) : ""];
      cols.forEach((c, j) => {
        doc.rect(x, y, c.w, rh);
        // Destination and supplier never get cut: the font shrinks, then the text wraps inside the row.
        const fit = j === 1 || j === 2 ? fitMapCell(cells[j]!, c.w - 3, rh, base, split) : { size: base, lines: [doc.splitTextToSize(cells[j]!, c.w - 2)[0] ?? ""] };
        doc.setFontSize(fit.size);
        const lh = fit.size * 0.3528 * 1.12;
        const y0 = y + rh / 2 - ((fit.lines.length - 1) * lh) / 2 + fit.size * 0.3528 * 0.35;
        fit.lines.forEach((ln, k) => { if (j === 1) doc.text(ln, x + 1.5, y0 + k * lh); else doc.text(ln, x + c.w / 2, y0 + k * lh, { align: "center" }); });
        doc.setFontSize(base);
        x += c.w;
      });
      y += rh;
    }
    // totals on last page
    x = m + 14 + 122 + 50; doc.setFont("helvetica", "bold");
    [26, 20, 24, 25].forEach((w, j) => { doc.rect(x, y, w, rh); const v = p === pages - 1 ? [fmtNum(totPeso, 2), fmtNum(totVol), "", ""][j]! : ""; doc.text(v, x + w / 2, y + rh / 2 + 1.1, { align: "center" }); x += w; });
    // ocorrências + diárias
    y = 21 + tableH + 4; doc.setFontSize(7.5);
    const occW = 205, gap = 6, diaW = cw - occW - gap, bh = 6;
    // Up to 8 lines; beyond that the last line points to the occurrences report.
    const shown: MapOccurrence[] = occs.length > 8 ? [...occs.slice(0, 7), { qtd: "", produto: `+ ${occs.length - 7} outras ocorrências`, cidade: "", obs: "Ver relatório de ocorrências" }] : occs;
    const bodyH = Math.min(24, Math.max(12, shown.length * 4)), orh = shown.length ? Math.min(4, bodyH / shown.length) : 0;
    gray(); doc.rect(m, y, occW, bh, "FD"); doc.text(`DIVERGÊNCIAS / OCORRÊNCIAS${shown.length ? "   (* NF com ocorrência em aberto)" : ""}`, m + occW / 2, y + 4.2, { align: "center" });
    const oc = [{ t: "QTD.", w: 16 }, { t: "PRODUTO", w: 62 }, { t: "CIDADE", w: 32 }, { t: "OBSERVAÇÃO", w: 95 }];
    x = m; doc.setFont("helvetica", "normal"); oc.forEach((c) => { doc.rect(x, y + bh, c.w, 5); doc.text(c.t, x + c.w / 2, y + bh + 3.6, { align: "center" }); doc.rect(x, y + bh + 5, c.w, bodyH); x += c.w; });
    shown.forEach((o, k) => {
      const oy = y + bh + 5 + k * orh; let ox = m;
      doc.setLineWidth(0.15); doc.line(m, oy + orh, m + occW, oy + orh); doc.setLineWidth(0.3);
      [o.qtd, o.produto, o.cidade, o.obs].forEach((t, j) => {
        const c = oc[j]!; const fit = fitMapCell(t, c.w - 2, orh, Math.min(7, orh * 2.2), split);
        doc.setFontSize(fit.size); const lh = fit.size * 0.3528 * 1.12;
        const y0 = oy + orh / 2 - ((fit.lines.length - 1) * lh) / 2 + fit.size * 0.3528 * 0.35;
        fit.lines.forEach((ln, q) => { if (j === 0) doc.text(ln, ox + c.w / 2, y0 + q * lh, { align: "center" }); else doc.text(ln, ox + 1, y0 + q * lh); });
        ox += c.w;
      });
    });
    doc.setFontSize(7.5);
    doc.setFont("helvetica", "bold"); gray(); doc.rect(m + occW + gap, y, diaW, bh, "FD"); doc.text("DIÁRIAS", m + occW + gap + diaW / 2, y + 4.2, { align: "center" }); doc.rect(m + occW + gap, y + bh, diaW, 5 + bodyH);
    // km
    y += bh + 5 + bodyH + 4; const kw = cw / 5;
    ["KM INICIAL", "KM FINAL", "KM RODADO", "QNT. LITROS", "VALOR"].forEach((t, j) => { gray(); doc.rect(m + j * kw, y, kw, 5, "FD"); doc.text(t, m + j * kw + kw / 2, y + 3.6, { align: "center" }); doc.rect(m + j * kw, y + 5, kw, 7); });
    // truck top view + info
    y += 12 + 4; const th = H - m - y;
    const bodyW = 165; doc.setLineWidth(0.8); doc.roundedRect(m, y, bodyW, th, 2, 2);
    doc.setLineWidth(0.4); doc.line(m + bodyW / 3, y, m + bodyW / 3, y + th); doc.line(m + 2 * bodyW / 3, y, m + 2 * bodyW / 3, y + th);
    doc.setLineWidth(0.8); doc.roundedRect(m + bodyW + 2, y + 2, 30, th - 4, 4, 4);
    doc.setLineWidth(0.4); doc.line(m + bodyW + 22, y + 5, m + bodyW + 26, y + th / 2); doc.line(m + bodyW + 26, y + th / 2, m + bodyW + 22, y + th - 5);
    const ix = m + bodyW + 40, iw = W - m - ix, lw = 28; const info: [string, string][] = [["CARGA Nº", h.carga], ["CONFERENTE", h.conferente ?? ""], ["MOTORISTA", h.motorista], ["PLACA", h.placa], ["DATA", h.data], ["HOR. INICIAL", ""], ["HOR. FINAL", ""], ["DOCA", h.doca ?? ""]];
    const ih = th / info.length; doc.setFontSize(7);
    info.forEach(([k, v], j) => {
      gray(); doc.rect(ix, y + j * ih, lw, ih, "FD"); doc.setFont("helvetica", "bold"); doc.setFontSize(7); doc.text(k, ix + 1.5, y + j * ih + ih / 2 + 1);
      doc.rect(ix + lw, y + j * ih, iw - lw, ih); doc.setFont("helvetica", "normal");
      const fit = fitMapCell(v, iw - lw - 3, ih, 7, split), lh = fit.size * 0.3528 * 1.12;
      doc.setFontSize(fit.size);
      const y0 = y + j * ih + ih / 2 - ((fit.lines.length - 1) * lh) / 2 + fit.size * 0.3528 * 0.35;
      fit.lines.forEach((ln, q) => doc.text(ln, ix + lw + 1.5, y0 + q * lh));
    });
    doc.setFontSize(6); doc.text(COMPANY.apresentacao, W - m, H - 3, { align: "right" });
  }
  return doc.output("blob");
}
