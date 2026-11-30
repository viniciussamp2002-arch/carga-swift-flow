import { describe, expect, it } from "vitest";
import { computeSimpleFreight, emptySimpleRule, toFreightRule, validateSimpleRule, type SimpleRule } from "./simple-freight";
const rule = (p: Partial<SimpleRule>): SimpleRule => ({ ...emptySimpleRule(), ...p });
describe("simple freight", () => {
  it("applies tax por dentro: 530 / (1 - 22,5%) = 683,87 with 153,87 tax", () => {
    const r = rule({ metodo: "fixo", fixo: 500, ad_valorem: { ativo: true, percentual: 1 }, impostos: { ativo: true, teresina: 2, interior: 22.5, outros: 12 } });
    const out = computeSimpleFreight(r, { peso: 100, valor: 3000, km: 100, cidade: "Campo Maior", uf: "PI" });
    expect(out).toMatchObject({ subtotal: 530, total: 683.87, imposto: 153.87 });
  });
  it("uses Teresina ISS, interior ICMS and interstate ICMS by destination", () => {
    const r = rule({ metodo: "fixo", fixo: 98, impostos: { ativo: true, teresina: 2, interior: 22.5, outros: 12 } });
    expect(computeSimpleFreight(r, { peso: 0, valor: 0, km: 0, cidade: "Teresina", uf: "PI" }).total).toBe(100);
    expect(computeSimpleFreight(r, { peso: 0, valor: 0, km: 0, cidade: "Caxias", uf: "MA" })).toMatchObject({ aliquota: 12 });
  });
  it("band by kg and ton", () => {
    const faixas = [{ inicio: 0, fim: 100, valor: 0.1 }, { inicio: 101, fim: 300, valor: 0.2 }];
    expect(computeSimpleFreight(rule({ faixas, unidade: "kg" }), { peso: 1000, valor: 0, km: 150, cidade: "x", uf: "PI" }).total).toBe(200);
    expect(computeSimpleFreight(rule({ faixas: [{ inicio: 0, fim: 100, valor: 35 }], unidade: "tonelada" }), { peso: 8500, valor: 0, km: 50, cidade: "x", uf: "PI" }).total).toBe(297.5);
  });
  it("missing distance is pending, never zero", () => {
    expect(computeSimpleFreight(rule({ faixas: [{ inicio: 0, fim: 100, valor: 1 }] }), { peso: 1, valor: 1, km: null, cidade: "x", uf: "PI" }).total).toBeNull();
  });
  it("percent on NF value", () => {
    expect(computeSimpleFreight(rule({ metodo: "percentual", percentual: 3 }), { peso: 0, valor: 1000, km: null, cidade: "x", uf: "PI" }).total).toBe(30);
  });
  it("detects overlapping and uncovered bands", () => {
    expect(validateSimpleRule(rule({ faixas: [{ inicio: 0, fim: 100, valor: 1 }, { inicio: 150, fim: 200, valor: 1 }] }))).toMatch(/não atendido/);
    expect(validateSimpleRule(rule({ faixas: [{ inicio: 0, fim: 100, valor: 1 }, { inicio: 50, fim: 200, valor: 1 }] }))).toMatch(/sobreposta/);
    expect(validateSimpleRule(rule({ faixas: [{ inicio: 0, fim: 100, valor: 1 }] }))).toBeNull();
  });
  it("compiles region taxes for the engine", () => {
    const ops = toFreightRule(rule({ metodo: "fixo", fixo: 1, impostos: { ativo: true, teresina: 2, interior: 22.5, outros: 12 } })).operacoes;
    expect(ops.map((o) => o.regiao)).toEqual(["capital", "interior", "interestadual"]);
    expect(ops.every((o) => o.por_dentro && o.base === "acumulado")).toBe(true);
  });
});

describe("inclusive integer distances", () => {
  const bands = [{ inicio: 0, fim: 80, valor: 1 }, { inicio: 81, fim: 150, valor: 2 }];
  const r = rule({ faixas: bands });
  const compute = (km: number) => computeSimpleFreight(r, { peso: 10, valor: 100, km, cidade: "x", uf: "PI" }).total;
  it("accepts 0–80 followed by 81–150", () => { expect(validateSimpleRule(r)).toBeNull(); });
  it("includes zero and 80 in the first band", () => { expect(compute(0)).toBe(10); expect(compute(80)).toBe(10); });
  it("includes 81 and 150 in the second band", () => { expect(compute(81)).toBe(20); expect(compute(150)).toBe(20); });
  it("leaves fractional and out-of-range distances pending", () => { expect(compute(80.5)).toBeNull(); expect(compute(151)).toBeNull(); });
  it("compiles inclusive semantics into the saved engine rule", () => { expect(toFreightRule(r).limites_inclusivos).toBe(true); });
  it("preserves legacy exclusive boundary calculations", () => {
    const legacy = rule({ limites_inclusivos: false, faixas: [{ inicio: 0, fim: 80, valor: 1 }, { inicio: 80, fim: 150, valor: 2 }] });
    expect(computeSimpleFreight(legacy, { peso: 10, valor: 100, km: 80, cidade: "x", uf: "PI" }).total).toBe(10);
    expect(computeSimpleFreight(legacy, { peso: 10, valor: 100, km: 80.5, cidade: "x", uf: "PI" }).total).toBe(20);
  });
});
