import { expect, it } from "vitest";
import { palletSheetHtml } from "./pallet-sheet";

it("the billing sheet lists clients, pallets and freights, and totals freight + unloading + industry → depot freight", () => {
  const html = palletSheetHtml({
    fornecedor: { nome: "JM-CAJUINA", cnpj: "10.329.901/0001-85" }, carrada: 800, carradas: 1,
    rows: [
      { cliente: "ASSAI LJ304", cidade: "Teresina/PI", nf: "1710", entrega: "02/12/2026", volumes: 66, pallets: 1, valorPallet: 200, frete: 200, descarga: 50 },
      { cliente: "ASSAI LJ228", cidade: "Teresina/PI", nf: "1709", entrega: "03/12/2026", volumes: 181, pallets: 2, valorPallet: 200, frete: 400, descarga: 0 },
    ],
  }, "12/12/2026");
  const money = (v: string) => html.replace(/\u00a0/g, " ").includes(v);
  expect(html).toContain("ASSAI LJ304");
  expect(money("R$ 250,00")).toBe(true);
  expect(money("R$ 650,00")).toBe(true);
  expect(money("R$ 800,00")).toBe(true);
  expect(money("R$ 1.450,00")).toBe(true);
  expect(html).toContain("Chave PIX: 33.146.732/0001-43 (CNPJ)");
  expect(html).toContain("FRETE INDUSTRIA PARA O DEPÓSITO");
});
