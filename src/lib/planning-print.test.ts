import { describe, expect, it } from "vitest";
import { planReportHtml, planRows } from "./planning-print";

const plan = { numero: "007", identificacao: "", observacoes: "", sequencia: ["PIRIPIRI/PI", "BREJO/MA"], notas: [
  { id: "1", numero: "10", cliente: "Mercado A", cidade: "Brejo", uf: "MA", fornecedor: "F1", peso: 100.5, volumes: 4 },
  { id: "2", numero: "11", cliente: "Mercado A", cidade: "Brejo", uf: "MA", fornecedor: "F1", peso: 50, volumes: 1 },
  { id: "3", numero: "12", cliente: "Loja B", cidade: "Piripiri", uf: "PI", fornecedor: "F2", peso: 20, volumes: 2 },
] };
const name = (n: { cliente?: string | null }) => n.cliente ?? "";

describe("planning print", () => {
  it("prints one numbered row per stop in the planned city order, like the Notas print", () => {
    expect(planRows(plan, name)).toEqual([
      ["1", "Loja B", "F2", "12", "PIRIPIRI/PI", "20,00", "2"],
      ["2", "Mercado A", "F1", "10, 11", "BREJO/MA", "150,50", "5"],
    ]);
  });
  it("has no city heading or subtotal rows and totals only the printed columns", () => {
    const html = planReportHtml([plan], name, undefined, ["seq", "cidade", "nfs", "peso"]);
    expect(html).not.toContain("Subtotal");
    expect(html).not.toContain("colspan");
    expect(html.match(/<tr/g)?.length).toBe(4);
    expect(html).toContain("<b>170,50</b>");
    expect(html).not.toContain("Volumes");
  });
});
