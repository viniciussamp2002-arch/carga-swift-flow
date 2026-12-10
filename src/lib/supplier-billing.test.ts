import { describe, expect, it } from "vitest";
import { billingLayout, billingLines, buildItalacExcelRows, isItalacSupplier, joinDistinct, lineReady, spreadsheetText } from "./supplier-billing";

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
