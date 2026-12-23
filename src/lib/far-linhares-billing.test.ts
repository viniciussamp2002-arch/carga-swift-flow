import { expect, it } from "vitest";
import { lopesBoletoValid } from "./lopes-billing";
import { FAR_LINHARES_SHEET_HEADERS, farLinharesPercent, farLinharesSheetTable, fmtPercent, isFarLinharesSupplier } from "./far-linhares-billing";

it("identifica apenas o CNPJ da Far Linhares LTDA", () => {
  expect(isFarLinharesSupplier("09.423.818/0001-91")).toBe(true);
  expect(isFarLinharesSupplier("09423818000191")).toBe(true);
  expect(isFarLinharesSupplier("74175159000183")).toBe(false);
  expect(isFarLinharesSupplier(null)).toBe(false);
});

it("calcula o percentual da NF pela regra de 5% e cai para a razão efetiva se houver ajuste manual", () => {
  const mem = { tarifa: 5, regras_aplicadas: { metodo: "percentual", tarifa: 5 } };
  expect(farLinharesPercent(1428, 71.4, mem, null)).toBe(5);
  expect(farLinharesPercent(1000, 65, mem, 65)).toBe(6.5);
  expect(farLinharesPercent(0, 0, null, null)).toBeNull();
  expect(fmtPercent(5)).toBe("5%");
  expect(fmtPercent(6.5)).toBe("6,50%");
  expect(fmtPercent(null)).toBe("—");
});

it("imprime as 8 colunas pedidas para Far Linhares com % NF e totais sem somar percentual", () => {
  expect(FAR_LINHARES_SHEET_HEADERS).toEqual(["NF", "Cliente", "Cidade / UF", "Entrega", "Peso (kg)", "Valor NF", "% NF", "Frete"]);
  const html = farLinharesSheetTable([
    { nf: "78658", cliente: "R G & Cia", cidade: "Rio Grande do Piauí/PI", entrega: "21/12/2026", peso: 120.5, valorNf: 1428, percentual: 5, frete: 71.4 },
    { nf: "78660", cliente: "J B Leal", cidade: "Inhuma/PI", entrega: "21/12/2026", peso: 79.5, valorNf: 1428, percentual: 5, frete: 71.4 },
  ]);
  const clean = html.replace(/\u00a0/g, " ");
  expect(clean).toContain("R G &amp; Cia");
  expect(clean).toContain(">5%<");
  expect(clean).toContain("200,00");
  expect(clean).toContain("R$ 2.856,00");
  expect(clean).toContain("R$ 142,80");
  expect(clean).toContain("TOTAL");
  expect(clean).not.toContain("Descarga");
  expect(clean).not.toContain("Diária");
});

it("envio da Far Linhares exige número e vencimento do boleto", () => {
  expect(lopesBoletoValid("FAR-123", "2026-12-30")).toBe(true);
  expect(lopesBoletoValid("   ", "2026-12-30")).toBe(false);
  expect(lopesBoletoValid("FAR-123", "")).toBe(false);
  expect(lopesBoletoValid("1".repeat(101), "2026-12-30")).toBe(false);
});
