import { describe, expect, it } from "vitest";
import { CARUPLAST_EMPTY, caruplastCharge, caruplastSavedLines, caruplastSheetBody, caruplastUnloading, isCaruplastSupplier, parseQty } from "./caruplast-billing";

describe("cobrança da Caruplast pela carta de acordo", () => {
  it("cobra R$ 40,00 por tonelada na descarga no depósito", () => {
    expect(caruplastUnloading(1000)).toBe(40);
    expect(caruplastUnloading(9477.6)).toBe(379.1);
    expect(caruplastUnloading(null)).toBe(0);
  });
  it("cobra R$ 20,00 por palete e R$ 35,00 por palete de madeira", () => {
    const c = caruplastCharge([], { ...CARUPLAST_EMPTY, paletes: 10, paletesMadeira: 4 });
    expect(c.lines.map((l) => l.valor)).toEqual([200, 140]);
    expect(c.total).toBe(340);
  });
  it("cobra carreta 1.450, truck 850 e toco 700", () => {
    expect(caruplastCharge([], { ...CARUPLAST_EMPTY, carretas: 1 }).total).toBe(1450);
    expect(caruplastCharge([], { ...CARUPLAST_EMPTY, trucks: 1 }).total).toBe(850);
    expect(caruplastCharge([], { ...CARUPLAST_EMPTY, tocos: 1 }).total).toBe(700);
  });
  it("soma os carros quando o frete foi feito em carreta e truck", () => {
    expect(caruplastCharge([], { ...CARUPLAST_EMPTY, carretas: 1, trucks: 1 }).total).toBe(2300);
  });
  it("soma descarga, paletes e carros no total", () => {
    const c = caruplastCharge([5000, 5000], { paletes: 10, paletesMadeira: 2, carretas: 1, trucks: 0, tocos: 1 });
    expect(c.descarga).toBe(400);
    expect(c.total).toBe(400 + 200 + 70 + 1450 + 700);
  });
  it("aceita só quantidade inteira", () => {
    expect(parseQty("")).toBe(0);
    expect(parseQty("12")).toBe(12);
    expect(parseQty("1,5")).toBeNaN();
    expect(parseQty("-1")).toBeNaN();
  });
  it("reconhece a Caruplast por qualquer filial", () => {
    expect(isCaruplastSupplier("10.174.534/0002-79")).toBe(true);
    expect(isCaruplastSupplier("10329901000185")).toBe(false);
  });
  it("imprime a composição e os três bancos", () => {
    const c = caruplastCharge([1000], { ...CARUPLAST_EMPTY, trucks: 1 });
    const html = caruplastSheetBody([{ nf: "1", cliente: "C", cidade: "TERESINA/PI", entrega: "01/12/2026", peso: 1000, valorNf: 10, descarga: 40 }], c.lines, c.total);
    for (const t of ["Entrega capital — Truck", "Banco do Brasil", "3507-6", "79350-7", "Bradesco", "31183-4", "Banco do Nordeste", "3138-7", "33.146.732/0001-43"]) expect(html).toContain(t);
    expect(html).toMatch(/TOTAL A PAGAR[\s\S]*890,00/);
  });
  it("lê a composição gravada na cobrança enviada", () => {
    expect(caruplastSavedLines([{ descricao: "Paletização", qtd: 3, unitario: 20, valor: 60 }, null, { valor: 1 }])).toEqual([{ descricao: "Paletização", qtd: 3, unitario: 20, valor: 60 }]);
  });
});
