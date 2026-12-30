import { describe, expect, it } from "vitest";
import { isItambeSupplier, itambeLines, itambeReceipts, itambeFaturaError, itambeUnloadMessage, itambeUnloadTotal } from "./itambe-billing";

describe("Itambé grouped presentation", () => {
  it("keeps notes of the saved import in one line", () => {
    const rows = [{ id: "1", grupo_importacao: "a" }, { id: "2", grupo_importacao: "a" }];
    expect(itambeLines(rows, (r) => r).map((g) => g.rows.map((r) => r.id))).toEqual([["1", "2"]]);
  });
  it("does not merge different imports or loose notes for the same client", () => {
    const rows = [{ id: "1", grupo_importacao: "a" }, { id: "2", grupo_importacao: "b" }, { id: "3", grupo_importacao: null }, { id: "4", grupo_importacao: null }];
    expect(itambeLines(rows, (r) => r).map((g) => g.rows.map((r) => r.id))).toEqual([["1"], ["2"], ["3"], ["4"]]);
  });
  it("recognizes Itambé without changing other suppliers", () => {
    expect(isItambeSupplier("16.849.231/0011-86")).toBe(true);
    expect(isItambeSupplier("02.089.969/0005-30")).toBe(false);
    expect(isItambeSupplier(null)).toBe(false);
  });
});

describe("Itambé unloading billed apart from freight", () => {
  const line = (recibo: number, valor: number) => ({ recibo, data: "10/12/2026", notas: "100, 101", transporte: "6100", cliente: "MERCADO <A>", cidade: "PICOS/PI", valor });
  it("keeps only receipts that cover an Itambé note", () => {
    const receipts = [{ id: "a", numero: 1, valor: 50, notas: ["n1", "x"] }, { id: "b", numero: 2, valor: 70, notas: ["y"] }];
    expect(itambeReceipts(["n1", "n2", null], receipts).map((r) => r.id)).toEqual(["a"]);
  });
  it("sums five receipts into one charge", () => {
    expect(itambeUnloadTotal([10.1, 20.2, 30.3, 40.4, 50.05].map((v, i) => line(i, v)))).toBe(151.05);
  });
  it("requires the invoice number before the receipts are billed", () => {
    expect(itambeFaturaError("")).toBe("Informe o número da fatura");
    expect(itambeFaturaError("   ")).toBe("Informe o número da fatura");
    expect(itambeFaturaError(null)).toBe("Informe o número da fatura");
    expect(itambeFaturaError("NF-e 1234")).toBeNull();
  });
  it("writes the message with one table row per receipt and the total", () => {
    const m = itambeUnloadMessage([line(7, 120), line(8, 80.5)]);
    expect(m.subject).toContain("2 recibo(s)");
    expect(m.text).toContain("7 | 10/12/2026 | 100, 101 | 6100 | MERCADO <A> | PICOS/PI");
    expect(m.text).toMatch(/Total: R\$\s200,50/);
    expect(m.html.match(/<tr>/g)).toHaveLength(4);
    expect(m.html).toContain("MERCADO &lt;A&gt;");
  });
});
