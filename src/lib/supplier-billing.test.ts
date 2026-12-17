import { describe, expect, it } from "vitest";
import { palletFreight, palletSheetTotals, parseAmount, suggestPallets, billingLayout, billingLines, buildItalacExcelRows, buildPaquetaExcelRows, isItalacSupplier, isPaquetaSupplier, joinDistinct, lineReady, paquetaExcelTotals, spreadsheetText } from "./supplier-billing";

type R = { id: string; g: string | null; st: string | null };
const get = { id: (r: R) => r.id, grupo: (r: R) => r.g, stage: (r: R) => r.st };

describe("supplier billing", () => {
  it("both Piracanjuba CNPJs use the Piracanjuba screen; other suppliers keep the standard one", () => {
    expect(billingLayout("02.089.969/0005-30")).toBe("piracanjuba");
    expect(billingLayout("02089969001340")).toBe("piracanjuba");
    expect(billingLayout("16849231001186")).toBe("padrao");
    expect(billingLayout(null)).toBe("padrao");
  });
  it("grouped notes share one line and loose notes stay alone", () => {
    const lines = billingLines<R>([{ id: "1", g: "a", st: "pendente" }, { id: "2", g: "a", st: "pendente" }, { id: "3", g: null, st: "pendente" }, { id: "4", g: null, st: "pendente" }], get);
    expect(lines.map((l) => l.notas.map((n) => n.id))).toEqual([["1", "2"], ["3"], ["4"]]);
  });
  it("a group with one note not delivered yet cannot be sent", () => {
    const [line] = billingLines<R>([{ id: "1", g: "a", st: "pendente" }, { id: "2", g: "a", st: "pendente" }, { id: "3", g: "a", st: null }], get);
    expect(lineReady(line!)).toBe(false);
    expect(line!.faltam.map((n) => n.id)).toEqual(["3"]);
    const [done] = billingLines<R>([{ id: "1", g: "a", st: "pendente" }, { id: "2", g: "a", st: "pendente" }, { id: "3", g: "a", st: "pendente" }], get);
    expect(lineReady(done!)).toBe(true);
  });
  it("lines with nothing left to send are not listed", () => {
    expect(billingLines<R>([{ id: "1", g: "a", st: "enviada" }, { id: "2", g: "a", st: null }, { id: "3", g: null, st: "paga" }], get)).toEqual([]);
  });
  it("copied text has one row per line and one cell per value", () => {
    expect(spreadsheetText([["123", "10 / 11", "T1", "D9"], ["124", "12", "", "a\tb"]])).toBe("123\t10 / 11\tT1\tD9\n124\t12\t\ta b");
    expect(joinDistinct(["1", "", null, "1", "2"])).toBe("1 / 2");
  });
  it("identifies Italac by CNPJ root regardless of branch or formatting", () => {
    expect(isItalacSupplier("01.257.995/0001-33")).toBe(true);
    expect(isItalacSupplier("01257995000214")).toBe(true);
    expect(isItalacSupplier("02089969001340")).toBe(false);
    expect(isItalacSupplier(null)).toBe(false);
  });
  it("builds Italac Excel rows from selected notes or all filtered notes", () => {
    const sample = [
      { id: "a", nf: "100", cliente: "Super A", cidadeUf: "Teresina/PI", entrega: "10/12/2026", peso: 1200.5, valorNf: 15000, doc: "456", calculado: true, frete: 350.25 },
      { id: "b", nf: "101", cliente: "Super B", cidadeUf: "Parnaíba/PI", entrega: "11/12/2026", peso: 800, valorNf: 9200.1, doc: "", calculado: false, frete: 0 },
    ];
    const getters = {
      id: (r: typeof sample[number]) => r.id,
      nf: (r: typeof sample[number]) => r.nf,
      cliente: (r: typeof sample[number]) => r.cliente,
      cidadeUf: (r: typeof sample[number]) => r.cidadeUf,
      entrega: (r: typeof sample[number]) => r.entrega,
      peso: (r: typeof sample[number]) => r.peso,
      valorNf: (r: typeof sample[number]) => r.valorNf,
      doc: (r: typeof sample[number]) => r.doc,
      calculado: (r: typeof sample[number]) => r.calculado,
      frete: (r: typeof sample[number]) => r.frete,
    };
    expect(buildItalacExcelRows(sample, [], getters)).toEqual([
      { NF: "100", Cliente: "Super A", "Cidade / UF": "Teresina/PI", Entrega: "10/12/2026", Peso: 1200.5, "Valor NF": 15000, "CT-e / NFS-e": "456", Frete: 350.25 },
      { NF: "101", Cliente: "Super B", "Cidade / UF": "Parnaíba/PI", Entrega: "11/12/2026", Peso: 800, "Valor NF": 9200.1, "CT-e / NFS-e": "", Frete: "Cálculo pendente" },
    ]);
    expect(buildItalacExcelRows(sample, ["b"], getters).map((r) => r.NF)).toEqual(["101"]);
  });
});

describe("Paquetá billing", () => {
  it("identifies Paquetá by its CNPJ root, including another branch", () => {
    expect(isPaquetaSupplier("14.515.522/0001-30")).toBe(true);
    expect(isPaquetaSupplier("14515522000213")).toBe(true);
    expect(isPaquetaSupplier("02089969000530")).toBe(false);
    expect(isPaquetaSupplier(null)).toBe(false);
  });

  it("exports only selected notes with the six requested columns and exact totals", () => {
    const sample = [
      { id: "a", nf: "100", cliente: "Super A", cidade: "Teresina", peso: 1200.5, valorNf: 15000, frete: 350.25, doc: "não exportar", descarga: 50 },
      { id: "b", nf: "101", cliente: "Super B", cidade: "Picos", peso: 800, valorNf: 9200.1, frete: 125.75, doc: "não exportar", descarga: 25 },
      { id: "c", nf: "102", cliente: "Não marcada", cidade: "Floriano", peso: 999, valorNf: 100, frete: 10 },
    ];
    const rows = buildPaquetaExcelRows(sample, ["a", "b"], {
      id: (r) => r.id,
      nf: (r) => r.nf,
      cliente: (r) => r.cliente,
      cidade: (r) => r.cidade,
      peso: (r) => r.peso,
      valorNf: (r) => r.valorNf,
      frete: (r) => r.frete,
    });
    expect(rows).toEqual([
      { "Nota fiscal": "100", Cliente: "Super A", Cidade: "Teresina", Peso: 1200.5, "Valor da nota": 15000, "Valor do frete": 350.25 },
      { "Nota fiscal": "101", Cliente: "Super B", Cidade: "Picos", Peso: 800, "Valor da nota": 9200.1, "Valor do frete": 125.75 },
    ]);
    expect(paquetaExcelTotals(rows)).toEqual({ peso: 2000.5, valorNf: 24200.1, frete: 476 });
  });
});

describe("pallet billing (JM Cajuína)", () => {
  it("JM Cajuína uses the pallet screen", () => {
    expect(billingLayout("10.329.901/0001-85")).toBe("pallet");
  });
  it("charges R$ 200 per pallet", () => {
    expect(palletFreight(1, 200)).toBe(200);
    expect(palletFreight(3, 200)).toBe(600);
    expect(palletFreight(1.5, 200)).toBe(300);
  });
  it("suggests about one pallet per 100 volumes without deciding it", () => {
    expect(suggestPallets(66)).toBe(1);
    expect(suggestPallets(181)).toBe(2);
    expect(suggestPallets(0)).toBeNull();
  });
  it("the sheet total adds delivery freights, client unloading and the R$ 800 industry → depot freight", () => {
    const t = palletSheetTotals([{ pallets: 1, frete: 200, descarga: 50 }, { pallets: 2, frete: 400, descarga: 0 }], 800);
    expect(t).toEqual({ pallets: 3, frete: 600, descarga: 50, carrada: 800, total: 1450 });
  });
  it("reads typed amounts in the Brazilian format", () => {
    expect(parseAmount("1.234,56")).toBe(1234.56);
    expect(parseAmount("200")).toBe(200);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("abc")).toBeNaN();
    expect(parseAmount("-5")).toBeNaN();
  });
});

import { copyGroup, teresinaSheetRow } from "./supplier-billing";

describe("Piracanjuba Teresina copy", () => {
  it("refuses a selection that mixes Teresina with other cities", () => {
    expect(copyGroup([true, false])).toBe("misturado");
    expect(copyGroup([true, true])).toBe("teresina");
    expect(copyGroup([false, false])).toBe("outras");
    expect(copyGroup([])).toBeNull();
  });
  it("fills the capitals spreadsheet from column A to P", () => {
    const line = { nfs: "55", emissao: "12/12/2026", valor: "48,25", dff: "8101307007", of: "6100280891", notas: "2580511 / 2580512", peso: "172,33" };
    expect(teresinaSheetRow(line, "02089969000530")).toEqual(["FRETE", "55", "12/12/2026", "48,25", "NÃO", "ISS_016.02", "8101307007", "6100280891", "2580511 / 2580512", "172,33", "48,25", "TRANSP. DE CARGAS MERIDA LTDA", "33.146.732/0001-43", "10010850", "02.089.969/0005-30", "5005"]);
    expect(teresinaSheetRow(line, "02.089.969/0013-40").slice(14)).toEqual(["02.089.969/0013-40", ""]);
  });
});
