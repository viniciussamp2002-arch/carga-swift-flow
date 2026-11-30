import { describe, expect, it } from "vitest";
import { supplierCards } from "./inbound-supplier-cards";
import { inboundPrintData } from "./inbound-print-columns";
describe("supplierCards", () => {
  it("counts a mixed load on each supplier card once and puts in-transit suppliers first", () => {
    const cards = supplierCards([
      { status: "recebida", fornecedor: "B", notas_fiscais: [{ fornecedor: "B" }, { fornecedor: "B" }] },
      { status: "em_transito", fornecedor: "A", notas_fiscais: [{ fornecedor: "C" }] },
    ]);
    expect(cards.map((c) => c.fornecedor)).toEqual(["A", "C", "B"]);
    expect(cards.find((c) => c.fornecedor === "B")).toEqual({ fornecedor: "B", transito: 0, recebidas: 1, total: 1 });
  });
});
describe("supplierCards order", () => {
  it("orders by loads in transit, descending, then by name; suppliers without transit last, by name", () => {
    const t = (fornecedor: string, n: number) => Array.from({ length: n }, () => ({ status: "em_transito", fornecedor }));
    const cards = supplierCards([
      { status: "recebida", fornecedor: "F" }, { status: "recebida", fornecedor: "E" },
      ...t("D", 1), ...t("B", 5), ...t("C", 3), ...t("A", 7), ...t("Z", 3),
    ]);
    expect(cards.map((c) => c.fornecedor)).toEqual(["A", "B", "C", "Z", "D", "E", "F"]);
  });
});
describe("inbound print", () => {
  it("gives every load the same column widths regardless of content", () => {
    const a = inboundPrintData(["nf", "cliente", "peso"], {}, [{ numero: "1", cliente: "X", peso: 1 }]);
    const b = inboundPrintData(["nf", "cliente", "peso"], {}, [{ numero: "123456", cliente: "Cliente com nome muito extenso", peso: 1000 }]);
    expect(a.widths).toEqual(b.widths);
    expect(a.widths.reduce((s, w) => s + w, 0)).toBeCloseTo(100);
  });
});
