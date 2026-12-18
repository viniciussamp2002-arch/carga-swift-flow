import { describe, expect, it } from "vitest";
import { inboundPrintData } from "./inbound-print-columns";

describe("seleção de dados para impressão de cargas de entrada", () => {
  const load = { numero_transporte: "53930043", transportadora: "Transportadora teste", data_carregamento: "2026-11-25" };
  const notes = [{ numero: "250405", peso: 508.35, volumes: 50, valor: 15000 }];

  it("inclui transporte, transportadora e data do carregamento selecionados", () => {
    expect(inboundPrintData(["transporte", "transportadora", "carregamento"], load, notes).rows)
      .toEqual([["53930043", "Transportadora teste", "25/11/2026"]]);
  });

  it("omite dados desmarcados sem alterar a nota original", () => {
    expect(inboundPrintData(["nf", "volumes"], load, notes).rows).toEqual([["250405", "50"]]);
    expect(notes[0]).toEqual({ numero: "250405", peso: 508.35, volumes: 50, valor: 15000 });
  });

  it("mantém todas as notas com os mesmos dados da carga", () => {
    expect(inboundPrintData(["transporte", "nf"], load, [...notes, { numero: "250406" }]).rows)
      .toEqual([["53930043", "250405"], ["53930043", "250406"]]);
  });

  it("agrupa notas do mesmo grupo em uma linha, somando peso, volumes e valor", () => {
    const grouped = [
      { numero: "1", cliente: "ATACADAO", peso: 10.5, volumes: 2, valor: 100, g: "a" },
      { numero: "2", cliente: "ATACADAO", peso: 0.25, volumes: 3, valor: 50, g: "a" },
      { numero: "3", cliente: "ASSAI", peso: 7, volumes: 1, valor: 20, g: "b" },
    ];
    const out = inboundPrintData(["nf", "cliente", "peso", "volumes"], load, grouped, (n) => n.g);
    expect(out.rows).toEqual([["1, 2", "ATACADAO", "10,75", "5"], ["3", "ASSAI", "7,00", "1"]]);
    expect(out.fit).toBe(0);
  });

  it("ordena automaticamente cidades de A a Z em cada carga, mesmo sem imprimir a coluna Cidade", () => {
    const original = [
      { numero: "1", cidade: "TERESINA" }, { numero: "2", cidade: "picos" },
      { numero: "3", cidade: "Água Branca" }, { numero: "4", cidade: "PARNAÍBA" },
      { numero: "5", cidade: " Picos " }, { numero: "6", cidade: null },
    ];
    for (const numero_transporte of ["100", "200"]) {
      expect(inboundPrintData(["nf"], { numero_transporte }, original).rows)
        .toEqual([["3"], ["4"], ["2"], ["5"], ["1"], ["6"]]);
    }
    expect(original.map(n => n.numero)).toEqual(["1", "2", "3", "4", "5", "6"]);
  });

  it("ordena as linhas agrupadas por cidade sem desfazer grupos nem modificar seus totais", () => {
    const grouped = [
      { numero: "1", cidade: "TERESINA", peso: 10, g: "a" },
      { numero: "2", cidade: "PICOS", peso: 7, g: "b" },
      { numero: "3", cidade: "TERESINA", peso: 5, g: "a" },
    ];
    expect(inboundPrintData(["nf", "cidade", "peso"], load, grouped, n => n.g).rows)
      .toEqual([["2", "PICOS", "7,00"], ["1, 3", "TERESINA", "15,00"]]);
  });
});
