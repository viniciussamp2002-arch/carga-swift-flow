import { describe, expect, it } from "vitest";
import { validateFreightRule, emptyFreightRule, integerBandDraft, nextBandStart } from "./freight";
describe("contract configuration", () => {
  it("rejects unprovided rates instead of treating zero as a contract", () => {
    expect(validateFreightRule(emptyFreightRule())).toBe("Informe a tarifa contratual");
  });
  it("accepts inclusive integer bands 0–80, 81–300 and 301–600", () => {
    expect(validateFreightRule({...emptyFreightRule(),metodo:"faixas",faixas:[{inicio:0,fim:80,tarifa:0.28,unidade:"kg"},{inicio:81,fim:300,tarifa:0.48,unidade:"kg"},{inicio:301,fim:600,tarifa:0.78,unidade:"kg"}]})).toBe(null);
  });
  it("rejects overlapping bands", () => {
    expect(validateFreightRule({...emptyFreightRule(),metodo:"faixas",faixas:[{inicio:0,fim:80,tarifa:0.28,unidade:"kg"},{inicio:70,fim:300,tarifa:0.48,unidade:"kg"}]})).toBe("Faixas sobrepostas ou com intervalo não coberto");
  });
  it("rejects uncovered distance gaps", () => {
    expect(validateFreightRule({...emptyFreightRule(),metodo:"faixas",faixas:[{inicio:0,fim:80,tarifa:0.28,unidade:"kg"},{inicio:90,fim:300,tarifa:0.48,unidade:"kg"}]})).toBe("Faixas sobrepostas ou com intervalo não coberto");
  });
  it("never combines ICMS and ISS", () => {
    expect(validateFreightRule({...emptyFreightRule(),tarifa:0.48,operacoes:[{nome:"ICMS",tipo:"icms",base:"frete",valor:12},{nome:"ISS",tipo:"iss",base:"frete",valor:5}]})).toBe("Configure ICMS ou ISS, não ambos");
  });
});
describe("integer band drafts", () => {
  it("starts the next band at 81 after 0–80", () => {
    expect(nextBandStart([{ fim: 80 }])).toBe(81);
    expect(nextBandStart([])).toBe(0);
  });
  it("normalizes a legacy draft without mutating the snapshot", () => {
    const bands = [{ inicio: 0, fim: 80 }, { inicio: 80, fim: 150 }];
    expect(integerBandDraft(bands, false)).toEqual([{ inicio: 0, fim: 80 }, { inicio: 81, fim: 150 }]);
    expect(bands[1]?.inicio).toBe(80);
  });
  it("rejects shared endpoints and fractional boundaries in new rules", () => {
    const bands = [{ inicio: 0, fim: 80, tarifa: 1, unidade: "kg" as const }, { inicio: 80, fim: 150, tarifa: 2, unidade: "kg" as const }];
    expect(validateFreightRule({ ...emptyFreightRule(), metodo: "faixas", faixas: bands })).toBe("Faixas sobrepostas ou com intervalo não coberto");
    expect(validateFreightRule({ ...emptyFreightRule(), metodo: "faixas", faixas: [{ inicio: 0, fim: 80.5, tarifa: 1, unidade: "kg" }] })).toBe("Informe quilômetros inteiros nas faixas");
  });
});
