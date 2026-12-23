import { expect, it } from "vitest";
import { banzeiroAmounts, banzeiroFreight, banzeiroTotals, isBanzeiroSupplier } from "./banzeiro-billing";
it("cobra dois reais por volume, sem peso ou serviços na fórmula", () => {
  expect(banzeiroFreight(100)).toBe(200);
  expect(banzeiroFreight(37)).toBe(74);
  expect(banzeiroFreight(0)).toBe(0);
});
it("preserva volume ausente como cálculo pendente", () => {
  expect(banzeiroFreight(null)).toBeNull();
  expect(banzeiroFreight(-1)).toBeNull();
});
it("aplica o preço informado e soma somente notas selecionadas", () => {
  expect(banzeiroFreight(3, 2.35)).toBe(7.05);
  expect(banzeiroTotals([{ nf: "1", cliente: "A", cidade: "Teresina", entrega: "", peso: 100, volumes: 30, descarga: 10, frete: 70 }, { nf: "2", cliente: "B", cidade: "Picos", entrega: "", peso: 200, volumes: 20, descarga: 0, frete: 40 }])).toEqual({ peso: 300, volumes: 50, descarga: 10, frete: 110 });
});
it("não aplica a regra de Banzeiro a JM-Cajuína ou outro fornecedor", () => {
  expect(isBanzeiroSupplier("15.084.386/0001-34")).toBe(true);
  expect(isBanzeiroSupplier("10329901000100")).toBe(false);
});

it("soma a descarga digitada ao frete por volume, sem incluir diária", () => {
  const manual = new Map([["nota-1", { descarga: 12.5, diaria: 99 }]]);
  expect(banzeiroAmounts("nota-1", 60, manual, [])).toEqual({ frete: 60, descarga: 12.5, total: 72.5 });
  expect(banzeiroAmounts("nota-1", null, manual, []).total).toBeNull();
});

it("mantém o frete pendente quando falta volume mesmo havendo descarga", () => {
  const manual = new Map([["nota-1", { descarga: 20, diaria: null }]]);
  expect(banzeiroFreight(null)).toBeNull();
  expect(banzeiroAmounts("nota-1", null, manual, []).total).toBeNull();
});
