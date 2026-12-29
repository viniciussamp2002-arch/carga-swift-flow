import { describe, expect, it } from "vitest";
import { isRancheiroNote, needsScheduling, noteArea, visibleInDeposito } from "./operational-area";

const ranch = new Set(["02924249001786"]);
describe("áreas operacionais", () => {
  it("identifica o Rancheiro pelo CNPJ do cadastro, não pelo nome", () => {
    expect(isRancheiroNote({ cnpj_emissor: "02.924.249/0017-86" }, ranch)).toBe(true);
    expect(isRancheiroNote({ cnpj_emissor: "11111111000111" }, ranch)).toBe(false);
    expect(isRancheiroNote({ cnpj_emissor: "", origem: "xml" }, ranch)).toBe(false);
    expect(isRancheiroNote({ romaneio_id: "r" }, new Set())).toBe(true);
  });
  it("nota de cliente com agendamento sai do Depósito", () => {
    expect(needsScheduling({ agendamentos: [{ status: "solicitado" }] })).toBe(true);
    expect(needsScheduling({ agendamentos: [] })).toBe(false);
    expect(needsScheduling({ agendamentos: { status: "confirmado" } })).toBe(true);
    expect(noteArea({ cnpj_emissor: "11111111000111", agendamentos: [{}] }, ranch)).toBe("agendamentos");
    expect(noteArea({ cnpj_emissor: "11111111000111", agendamentos: [] }, ranch)).toBe("deposito");
  });
  it("nota do Rancheiro com agendamento mantém o vínculo principal com o Rancheiro", () => {
    expect(noteArea({ cnpj_emissor: "02924249001786", agendamentos: [{}] }, ranch)).toBe("rancheiro");
  });
  it("no Depósito, 'Mostrar todas' inclui notas de agendamento sem misturar o Rancheiro", () => {
    const deposito = { cnpj_emissor: "11111111000111", agendamentos: [] };
    const agendamento = { cnpj_emissor: "11111111000111", agendamentos: [{ status: "solicitado" }] };
    const rancheiroNota = { cnpj_emissor: "02924249001786", agendamentos: [{ status: "solicitado" }] };
    expect(visibleInDeposito(deposito, ranch, false)).toBe(true);
    expect(visibleInDeposito(agendamento, ranch, false)).toBe(false);
    expect(visibleInDeposito(agendamento, ranch, true)).toBe(true);
    expect(visibleInDeposito(rancheiroNota, ranch, true)).toBe(false);
  });
  it("notas entregues ficam ocultas na lista normal e disponíveis durante a pesquisa", () => {
    const entregue = { cnpj_emissor: "11111111000111", agendamentos: [], status: "entregue" };
    expect(visibleInDeposito(entregue, ranch, false)).toBe(false);
    expect(visibleInDeposito(entregue, ranch, true, "   ")).toBe(false);
    expect(visibleInDeposito(entregue, ranch, false, "544")).toBe(true);
    expect(visibleInDeposito({ ...entregue, status: "disponivel" }, ranch, false)).toBe(true);
  });
  it("a pesquisa encontra a nota entregue também quando ela é de Agendamentos ou do Rancheiro", () => {
    const entregue = { cnpj_emissor: "11111111000111", agendamentos: [{}], status: "entregue" };
    expect(visibleInDeposito(entregue, ranch, false, "544")).toBe(true);
    expect(visibleInDeposito({ ...entregue, cnpj_emissor: "02924249001786" }, ranch, false, "544")).toBe(true);
    expect(visibleInDeposito(entregue, ranch, true)).toBe(false);
    expect(visibleInDeposito({ ...entregue, status: "disponivel" }, ranch, false, "544")).toBe(false);
  });
  it("mantém no depósito a nota recusada que aguarda refatura e esconde a recusa encerrada", () => {
    const none = new Set<string>();
    expect(visibleInDeposito({ status: "devolvida", refatura: "aguardando" }, none, false)).toBe(true);
    expect(visibleInDeposito({ status: "devolvida", refatura: null }, none, false)).toBe(false);
    expect(visibleInDeposito({ status: "devolvida", refatura: "refaturada" }, none, false)).toBe(false);
    expect(visibleInDeposito({ status: "devolvida", refatura: "refaturada" }, none, false, "123")).toBe(true);
  });
});
