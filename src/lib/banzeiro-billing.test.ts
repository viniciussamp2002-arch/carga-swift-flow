import { expect, it } from "vitest";
import { banzeiroFreight, banzeiroTotals, isBanzeiroSupplier } from "./banzeiro-billing";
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
  expect(banzeiroTotals([{ nf: "1", cliente: "A", cidade: "Teresina", entrega: "", peso: 100, volumes: 30, frete: 60 }, { nf: "2", cliente: "B", cidade: "Picos", entrega: "", peso: 200, volumes: 20, frete: 40 }])).toEqual({ peso: 300, volumes: 50, frete: 100 });
});
it("não aplica a regra de Banzeiro a JM-Cajuína ou outro fornecedor", () => {
  expect(isBanzeiroSupplier("15.084.386/0001-34")).toBe(true);
  expect(isBanzeiroSupplier("10329901000100")).toBe(false);
});
