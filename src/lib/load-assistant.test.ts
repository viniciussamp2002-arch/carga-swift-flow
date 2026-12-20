import { describe, expect, it } from "vitest";
import { assemble, buildPrompt, cityBlocks, loadsView, moveCity, planNumbers, routeMemory, sanitizePlan, type AiPlan, type AssistNote } from "./load-assistant";

const n = (id: string, cidade: string, peso: number, extra: Partial<AssistNote> = {}): AssistNote =>
  ({ id, numero: id, cliente: `Cliente ${id}`, cnpj_destinatario: id, fornecedor: "F", cnpj_emissor: "1", cidade, uf: "PI", peso, volumes: 1, agendada: null, ...extra });
const cars = [{ placa: "AAA1A11", capacidade: 10000 }, { placa: "BBB2B22", capacidade: 6000 }];
const plan = (cargas: AiPlan["cargas"]): AiPlan => ({ cargas, fora: [], resumo: "" });

describe("assistente de montagem de cargas", () => {
  it("nunca passa da capacidade do carro e cada nota entra em um só carro", () => {
    const notes = [n("1", "Picos", 6000), n("2", "Picos", 5000), n("3", "Inhuma", 3000)];
    const a = assemble(plan([{ placa: "AAA1A11", cidades: ["PICOS/PI", "INHUMA/PI"], motivo: "" }, { placa: "BBB2B22", cidades: ["PICOS/PI"], motivo: "" }]), notes, cars);
    const v = loadsView(notes, a, cars);
    expect(v.cargas.map((c) => c.peso)).toEqual([9000, 5000]);
    expect(v.cargas.every((c) => c.peso <= c.capacidade && c.excesso === 0)).toBe(true);
    expect(Object.keys(a.carro).sort()).toEqual(["1", "2", "3"]);
    expect(v.cargas[0]!.cidades.map((c) => c.cidade)).toEqual(["PICOS/PI", "INHUMA/PI"]);
    expect(v.cargas[0]!.ocupacao).toBe(90);
  });
  it("embarca primeiro a entrega agendada mais próxima", () => {
    const notes = [n("1", "Picos", 5000), n("2", "Picos", 5000, { agendada: "2026-12-22" }), n("3", "Picos", 5000, { agendada: "2026-12-21" })];
    const a = assemble(plan([{ placa: "AAA1A11", cidades: ["PICOS/PI"], motivo: "" }]), notes, cars);
    expect(Object.keys(a.carro).sort()).toEqual(["2", "3"]);
    expect(a.fora).toEqual({ "1": "sem_espaco" });
  });
  it("a entrega agendada embarca mesmo quando outra cidade sem agendamento vem antes e enche o carro", () => {
    const notes = [n("1", "Picos", 9000), n("2", "Inhuma", 3000, { agendada: "2026-12-21" }), n("3", "Inhuma", 500)];
    const a = assemble(plan([{ placa: "AAA1A11", cidades: ["PICOS/PI", "INHUMA/PI"], motivo: "" }]), notes, cars);
    expect(a.carro).toEqual({ "2": "AAA1A11", "3": "AAA1A11" });
    expect(a.fora).toEqual({ "1": "sem_espaco" });
    expect(a.ordem["AAA1A11"]).toEqual(["INHUMA/PI"]);
    const b = assemble(plan([{ placa: "AAA1A11", cidades: ["PICOS/PI", "INHUMA/PI"], motivo: "" }]), [n("1", "Picos", 6000), ...notes.slice(1)], cars);
    expect(Object.keys(b.carro).sort()).toEqual(["1", "2", "3"]);
    expect(b.ordem["AAA1A11"]).toEqual(["PICOS/PI", "INHUMA/PI"]);
  });
  it("mantém as notas do mesmo cliente juntas quando cabem", () => {
    const notes = [n("1", "Picos", 4000, { cnpj_destinatario: "77" }), n("2", "Picos", 5000, { cnpj_destinatario: "88" }), n("3", "Picos", 4000, { cnpj_destinatario: "77" })];
    const a = assemble(plan([{ placa: "AAA1A11", cidades: ["PICOS/PI"], motivo: "" }]), notes, cars);
    expect([a.carro["1"], a.carro["3"]]).toEqual(["AAA1A11", "AAA1A11"]);
    expect(a.carro["2"]).toBeUndefined();
  });
  it("explica por que a nota ficou de fora", () => {
    const notes = [n("1", "Altos", 44000), n("2", "Floriano", 2000), n("3", "Picos", 7000), n("4", "Picos", 7000)];
    const a = assemble(plan([{ placa: "AAA1A11", cidades: ["PICOS/PI"], motivo: "" }]), notes, cars);
    expect(a.fora).toEqual({ "1": "acima_capacidade", "2": "sem_carro", "4": "sem_espaco" });
    expect(loadsView(notes, a, cars).fora.map((f) => f.cidade)).toEqual(["ALTOS/PI", "FLORIANO/PI", "PICOS/PI"]);
  });
  it("descarta placa e cidade que a IA inventou e reconhece nomes sem acento", () => {
    const p = sanitizePlan({ cargas: [
      { placa: "aaa-1a11", cidades: ["São João do Arraial/PI", "sao joao do arraial / pi", "Marte/XX"], motivo: "rota norte" },
      { placa: "ZZZ9Z99", cidades: ["PICOS/PI"], motivo: "" }, { placa: "AAA1A11", cidades: ["PICOS/PI"], motivo: "" },
    ], fora: [{ cidade: "Marte/XX", motivo: "x" }, { cidade: "picos/pi", motivo: "sem carro" }], resumo: 7 }, cars, ["SAO JOAO DO ARRAIAL/PI", "PICOS/PI"]);
    expect(p.cargas).toEqual([{ placa: "AAA1A11", cidades: ["SAO JOAO DO ARRAIAL/PI", "PICOS/PI"], motivo: "rota norte" }]);
    expect(p.fora).toEqual([{ cidade: "PICOS/PI", motivo: "sem carro" }]);
    expect(p.resumo).toBe("");
    expect(sanitizePlan(null, cars, [])).toEqual({ cargas: [], fora: [], resumo: "" });
  });
  it("aprende com o histórico quais cidades saem juntas e as rotas já feitas", () => {
    const m = routeMemory([
      { numero: 1, placa: "AAA1A11", cidades: ["INHUMA/PI", "PICOS/PI"], peso: 16000 },
      { numero: 2, placa: "AAA1A11", cidades: ["Inhuma/PI", "Picos/PI"], peso: 12000 },
      { numero: 3, placa: "BBB2B22", cidades: ["TERESINA/PI"], peso: 5000 },
      { numero: 4, placa: null, cidades: ["CORRENTE/PI", "BOM JESUS/PI"], peso: 9000 },
    ], ["PICOS/PI", "TERESINA/PI", "ALTOS/PI"]);
    expect(m.cidades).toEqual([
      { cidade: "PICOS/PI", cargas: 2, sozinha: 0, junto: [{ cidade: "INHUMA/PI", vezes: 2 }] },
      { cidade: "TERESINA/PI", cargas: 1, sozinha: 1, junto: [] },
      { cidade: "ALTOS/PI", cargas: 0, sozinha: 0, junto: [] },
    ]);
    expect(m.rotas).toEqual([{ cidades: ["INHUMA/PI", "PICOS/PI"], vezes: 2, peso: 14000 }]);
    expect(m.carros).toEqual([{ placa: "AAA1A11", cargas: 2, maiorPeso: 16000 }, { placa: "BBB2B22", cargas: 1, maiorPeso: 5000 }]);
  });
  it("resume as notas por cidade e não envia nome de cliente para a IA", () => {
    const notes = [n("1", "Picos", 100, { cliente: "MERCADO SEGREDO" }), n("2", "Picos", 300, { agendada: "2026-12-23" }), n("3", "Altos", 50)];
    const blocks = cityBlocks(notes);
    expect(blocks).toEqual([
      { cidade: "PICOS/PI", notas: 2, clientes: 2, peso: 400, maior: 300, agendada: "2026-12-23" },
      { cidade: "ALTOS/PI", notas: 1, clientes: 1, peso: 50, maior: 50, agendada: null },
    ]);
    const p = buildPrompt({ vehicles: cars, blocks, memory: routeMemory([], blocks.map((b) => b.cidade)), orientacoes: "Picos nunca com Parnaíba", hoje: "" });
    expect(p.input).toContain("PICOS/PI | 2 | 2 | 400 kg | 300 kg | 2026-12-23");
    expect(p.input).toContain("Picos nunca com Parnaíba");
    expect(p.input).not.toContain("MERCADO SEGREDO");
  });
  it("move uma cidade inteira entre carros no ajuste manual", () => {
    const notes = [n("1", "Picos", 3000), n("2", "Picos", 2000), n("3", "Inhuma", 1000)];
    const a = assemble(plan([{ placa: "AAA1A11", cidades: ["PICOS/PI", "INHUMA/PI"], motivo: "" }]), notes, cars);
    const b = moveCity(a, notes, "PICOS/PI", "AAA1A11", "BBB2B22");
    expect(loadsView(notes, b, cars).cargas.map((c) => [c.peso, c.cidades.map((x) => x.cidade)])).toEqual([[1000, ["INHUMA/PI"]], [5000, ["PICOS/PI"]]]);
    const c = moveCity(b, notes, "PICOS/PI", "BBB2B22", null);
    expect(c.fora).toEqual({ "1": "sem_carro", "2": "sem_carro" });
    expect(moveCity(c, notes, "PICOS/PI", null, "AAA1A11").fora).toEqual({});
    expect(a.carro["1"]).toBe("AAA1A11");
  });
  it("numera os planejamentos em sequência", () => {
    expect(planNumbers(["003", "010"], 3)).toEqual(["011", "012", "013"]);
  });
});
