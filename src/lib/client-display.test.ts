import { expect, it } from "vitest";
import { clientGroupKey, pedidoClientName, schedulingClientName } from "./client-display";
it("keeps the Rancheiro client code before the registered nickname", () => {
  expect(pedidoClientName("00123 - CLIENTE EMPRESARIAL", "Assaí Centro")).toBe("00123 - Assaí Centro");
  expect(pedidoClientName("00123 CLIENTE EMPRESARIAL", "Assaí Centro")).toBe("00123 - Assaí Centro");
});
it("does not invent a client code or remove the original when no alias exists", () => {
  expect(pedidoClientName("CLIENTE EMPRESARIAL", "Assaí Centro")).toBe("Assaí Centro");
  expect(pedidoClientName("00123 - CLIENTE EMPRESARIAL", "00123 - CLIENTE EMPRESARIAL")).toBe("00123 - CLIENTE EMPRESARIAL");
  expect(pedidoClientName(null, "")).toBe("—");
});
it("uses a nickname linked by CNPJ without changing the fiscal name", () => { expect(schedulingClientName("Cliente Empresarial", "12.345.678/0001-90", [{ cnpj: "12345678000190", apelido: "Cliente Curto" }])).toBe("Cliente Curto"); });
it("retains the original name when no nickname is registered", () => { expect(schedulingClientName("Cliente Empresarial", "12345678000190", [{ cnpj: "12345678000190", apelido: " " }])).toBe("Cliente Empresarial"); });
it("does not apply another client's nickname", () => { expect(schedulingClientName("Cliente Empresarial", "12345678000190", [{ cnpj: "99999999000199", apelido: "Outro" }])).toBe("Cliente Empresarial"); });
it("groups the same client by normalized CNPJ, not by name", () => { expect(clientGroupKey({ cnpj_destinatario: "12.345.678/0001-90", cliente: "A" })).toBe(clientGroupKey({ cnpj_destinatario: "12345678000190", cliente: "B" })); expect(clientGroupKey({ cnpj_destinatario: "1", cliente: "A" })).not.toBe(clientGroupKey({ cnpj_destinatario: "2", cliente: "A" })); });
it("paints only clients that require scheduling with their registered pastel colour", async () => {
  const { clientRowColor } = await import("./client-display");
  const clients = [{ cnpj: "12345678000190", cor: "laranja", necessita_agendamento: true }, { cnpj: "22222222000122", cor: "azul", necessita_agendamento: false }, { cnpj: "33333333000133", cor: "verde", necessita_agendamento: true }, { cnpj: "44444444000144", cor: null, necessita_agendamento: true }];
  expect(clientRowColor("12.345.678/0001-90", clients)).toBe("laranja");
  expect(clientRowColor("22222222000122", clients)).toBeNull();
  expect(clientRowColor("33333333000133", clients)).toBeNull();
  expect(clientRowColor("44444444000144", clients)).toBeNull();
  expect(clientRowColor(null, clients)).toBeNull();
});
