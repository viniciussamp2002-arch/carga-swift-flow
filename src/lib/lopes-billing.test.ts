import { expect, it } from "vitest";
import { isUrbanoFormosaSupplier, isUrbanoSaoGabrielSupplier, isLopesSupplier, lopesBoletoValid, lopesAmounts, lopesSheetTable } from "./lopes-billing";

it("Lopes soma descarga e diária ao frete, sem converter cálculo pendente em zero", () => {
  const manual = new Map([["a", { descarga: 50, diaria: 20 }]]);
  expect(lopesAmounts("a", 100, manual, []).total).toBe(170);
  expect(lopesAmounts("a", null, manual, []).total).toBeNull();
  expect(isLopesSupplier("74.175.159/0001-83")).toBe(true);
  expect(isLopesSupplier("14.515.522/0001-30")).toBe(false);
});

it("recibo compartilhado é somado uma vez, com centavos preservados, e manual prevalece", () => {
  const rec = [{ id: "r", numero: 1, valor: 100.01, notas: ["b", "a"] }];
  expect(lopesAmounts("a", 100, new Map(), rec)).toMatchObject({ descarga: 50.01, total: 150.01 });
  expect(lopesAmounts("b", 100, new Map(), rec)).toMatchObject({ descarga: 50, total: 150 });
  expect(lopesAmounts("a", 100, new Map([["a", { descarga: 0, diaria: null }]]), rec).total).toBe(100);
});

it("folha detalha e totaliza somente as linhas fornecidas", () => {
  const html = lopesSheetTable([{ nf: "123", cliente: "Cliente & Lopes", cidade: "Teresina/PI", entrega: "18/12/2026", peso: 100, valorNf: 1000, doc: "CT123", frete: 100, descarga: 50, diaria: 20, total: 170 }]);
  expect(html).toContain("CT123");
  expect(html).toContain("Cliente &amp; Lopes");
  expect(html.replace(/\u00a0/g, " ")).toContain("R$ 170,00");
  expect(html).toContain("TOTAL");
  expect(html).toContain("100,00");
});

it("envio Lopes exige número e vencimento do boleto", () => {
  expect(lopesBoletoValid("BL-123", "2026-12-30")).toBe(true);
  expect(lopesBoletoValid("   ", "2026-12-30")).toBe(false);
  expect(lopesBoletoValid("BL-123", "")).toBe(false);
  expect(lopesBoletoValid("1".repeat(101), "2026-12-30")).toBe(false);
});

it("NORSAL soma os serviços depois do frete já tributado, preservando o valor original", () => {
  // Frete já calculado de 125; descarga 50 e diária 20 não recebem novo imposto.
  const manual = new Map([["nf-norsal", { descarga: 50, diaria: 20 }]]);
  expect(lopesAmounts("nf-norsal", 125, manual, [])).toEqual({ frete: 125, descarga: 50, diaria: 20, total: 195 });
  expect(lopesAmounts("nf-norsal", null, manual, []).total).toBeNull();
});

it("Urbano–São Gabriel soma frete, descarga e diária sem incluir Formosa", () => {
  expect(isUrbanoSaoGabrielSupplier("84.432.111/0002-48")).toBe(true);
  expect(isUrbanoSaoGabrielSupplier("84432111002100")).toBe(false);
  const services = new Map([["nf", { descarga: 50, diaria: 20 }]]);
  expect(lopesAmounts("nf", 100, services, [])).toEqual({ frete: 100, descarga: 50, diaria: 20, total: 170 });
  expect(lopesAmounts("nf", null, services, []).total).toBeNull();
});

it("Urbano–Formosa soma os serviços das cinco notas em um boleto", () => {
  expect(isUrbanoFormosaSupplier("84.432.111/0021-00")).toBe(true);
  expect(isUrbanoFormosaSupplier("84432111000248")).toBe(false);
  const ids = ["a", "b", "c", "d", "e"];
  const services = new Map(ids.map((id) => [id, { descarga: 50, diaria: 20 }]));
  expect(ids.reduce((sum, id) => sum + (lopesAmounts(id, 100, services, []).total ?? 0), 0)).toBe(850);
  expect(lopesAmounts("a", null, services, []).total).toBeNull();
});

it("boleto da Formosa exige número e vencimento para o grupo", () => {
  expect(lopesBoletoValid("FORMOSA-5", "2026-12-30")).toBe(true);
  expect(lopesBoletoValid("", "2026-12-30")).toBe(false);
  expect(lopesBoletoValid("FORMOSA-5", "")).toBe(false);
});
