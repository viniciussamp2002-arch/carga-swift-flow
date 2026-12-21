import { describe, expect, it } from "vitest";
import { computeSimpleFreight, emptySimpleRule, toFreightRule, validateSimpleRule, type SimpleRule } from "./simple-freight";
const rule = (p: Partial<SimpleRule>): SimpleRule => ({ ...emptySimpleRule(), ...p });
describe("simple freight", () => {
  it("applies each distance band's percentage to NF value, independently of weight", () => {
    const r = rule({ unidade: "percentual", faixas: [{ inicio: 0, fim: 80, valor: 2 }, { inicio: 81, fim: 150, valor: 3.5 }] });
    expect(validateSimpleRule(r)).toBeNull();
    const x = { peso: 100, valor: 1000, cidade: "Altos", uf: "PI" };
    expect(computeSimpleFreight(r, { ...x, km: 80 }).total).toBe(20);
    expect(computeSimpleFreight(r, { ...x, km: 81, peso: 9000 }).total).toBe(35);
    expect(computeSimpleFreight(r, { ...x, km: null }).total).toBeNull();
    expect(toFreightRule(r)).toMatchObject({ metodo: "faixas", base_percentual: "nf", faixas: [{ unidade: "percentual", tarifa: 2 }, { unidade: "percentual", tarifa: 3.5 }] });
  });
  it("rejects invalid band percentages and rounds the NF-based amount", () => {
    const r = rule({ unidade: "percentual", faixas: [{ inicio: 0, fim: 80, valor: 3.5 }] });
    expect(computeSimpleFreight(r, { peso: 1, valor: 1234.56, km: 50, cidade: "Altos", uf: "PI" }).total).toBe(43.21);
    for (const valor of [0, -1, 100, NaN]) expect(validateSimpleRule({ ...r, faixas: [{ inicio: 0, fim: 80, valor }] })).not.toBeNull();
  });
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
  it("allows uncovered bands and rejects overlaps", () => {
    expect(validateSimpleRule(rule({ faixas: [{ inicio: 0, fim: 100, valor: 1 }, { inicio: 150, fim: 200, valor: 1 }] }))).toBeNull();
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
  it("saves 0–43 and 250–300 and leaves 44–249 pending for every unit", () => {
    for (const unidade of ["kg", "tonelada", "percentual"] as const) {
      const r = rule({ unidade, faixas: [{ inicio: 0, fim: 43, valor: 2 }, { inicio: 250, fim: 300, valor: 3 }] });
      expect(validateSimpleRule(r)).toBeNull();
      for (const km of [44, 100, 249, 301]) expect(computeSimpleFreight(r, { peso: 1000, valor: 1000, km, cidade: "x", uf: "PI" })).toEqual({ situacao: "calculo_pendente", total: null });
      for (const km of [0, 43, 250, 300]) expect(computeSimpleFreight(r, { peso: 1000, valor: 1000, km, cidade: "x", uf: "PI" }).total).not.toBeNull();
      expect(validateSimpleRule({ ...r, faixas: [{ inicio: 250, fim: 300, valor: 3 }] })).toBeNull();
    }
  });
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

describe("fixed value per city group", () => {
  it("charges 79.39 once for three grouped notes, with tax only on the single additional charge", () => {
    const r = rule({ unidade: "tonelada", faixas: [{ inicio: 0, fim: 100, valor: 299.52 }], grupos: { ativo: true, itens: [{ nome: "42 A 100", valor: 79.39, cidades: [{ cidade: "ALTOS", uf: "PI" }] }] }, impostos: { ativo: true, teresina: 2, interior: 22.5, outros: 12 } });
    const rows = [true, false, false].map(cobrarFixoGrupo => computeSimpleFreight(r, { peso: 100, valor: 0, km: 50, cidade: "ALTOS", uf: "PI", cobrarFixoGrupo }));
    expect(rows.map(x => x.fixo_grupo)).toEqual([79.39, 0, 0]);
    expect(rows.map(x => x.total)).toEqual([141.08, 38.65, 38.65]);
    expect(rows.reduce((sum, x) => sum + (x.total ?? 0), 0)).toBeCloseTo(218.38, 2);
    expect(toFreightRule(r).operacoes.filter(o => o.tipo === "fixo").every(o => o.por_agrupamento)).toBe(true);
  });
  it("restores 79.39 per note when the three notes are separate", () => {
    const r = rule({ metodo: "fixo", fixo: 10, grupos: { ativo: true, itens: [{ nome: "42 A 100", valor: 79.39, cidades: [{ cidade: "ALTOS", uf: "PI" }] }] } });
    const rows = [1, 2, 3].map(() => computeSimpleFreight(r, { peso: 0, valor: 0, km: 50, cidade: "ALTOS", uf: "PI" }));
    expect(rows.map(x => x.total)).toEqual([89.39, 89.39, 89.39]);
  });
  const picos = { nome: "Polo Picos", valor: 350, cidades: [{ cidade: "PICOS", uf: "PI" }, { cidade: "OEIRAS", uf: "PI" }] };
  const norte = { nome: "", valor: 500, cidades: [{ cidade: "PARNAIBA", uf: "PI" }] };
  const r = rule({ faixas: [{ inicio: 0, fim: 600, valor: 0.1 }], grupos: { ativo: true, itens: [picos, norte] } });
  const at = (cidade: string, km: number | null, x = r) => computeSimpleFreight(x, { peso: 1000, valor: 5000, km, cidade, uf: "PI" }).total;
  it("a group city pays the band freight plus its group's fixed value, never the fixed value alone", () => {
    expect(at("Picos", 310)).toBe(450);
    expect(at("OEIRAS", 280)).toBe(450);
    expect(at("PARNAIBA", 340)).toBe(600);
  });
  it("a city outside every group pays only the supplier's default method", () => { expect(at("FLORIANO", 240)).toBe(100); });
  it("a group city still needs its distance for the band freight", () => { expect(at("PICOS", null)).toBeNull(); });
  it("groups switched off are ignored", () => { expect(at("PICOS", 310, { ...r, grupos: { ativo: false, itens: [picos] } })).toBe(100); });
  it("ad valorem and tax apply over band freight plus the group's value", () => {
    const x = { ...r, ad_valorem: { ativo: true, percentual: 1 }, impostos: { ativo: true, teresina: 2, interior: 22.5, outros: 12 } };
    expect(computeSimpleFreight(x, { peso: 1000, valor: 5000, km: 310, cidade: "PICOS", uf: "PI" })).toMatchObject({ base: 100, fixo_grupo: 350, subtotal: 500, total: 645.16 });
  });
  it("rounds each step to two decimals: 101,7 kg × 257,92/t = 26,23; + 40,13 = 66,36; ÷ 0,98 = 67,71", () => {
    const x = rule({ unidade: "tonelada", faixas: [{ inicio: 0, fim: 41, valor: 257.92 }], impostos: { ativo: true, teresina: 2, interior: 22.5, outros: 12 }, grupos: { ativo: true, itens: [{ nome: "CAPITAL", valor: 40.13, cidades: [{ cidade: "TERESINA", uf: "PI" }] }] } });
    expect(computeSimpleFreight(x, { peso: 101.7, valor: 3040, km: 0, cidade: "TERESINA", uf: "PI" })).toMatchObject({ base: 26.23, fixo_grupo: 40.13, subtotal: 66.36, imposto: 1.35, total: 67.71 });
  });
  it("rejects a city in two groups, a group without value and a group without cities", () => {
    const g = (itens: typeof picos[]) => validateSimpleRule({ ...r, grupos: { ativo: true, itens } });
    expect(g([picos, norte])).toBeNull();
    expect(g([picos, { nome: "B", valor: 200, cidades: [{ cidade: "picos ", uf: "pi" }] }])).toMatch(/PICOS|picos/);
    expect(g([{ ...picos, valor: 0 }])).toMatch(/valor fixo/);
    expect(g([{ ...picos, cidades: [] }])).toMatch(/cidades/);
    expect(g([])).toMatch(/ao menos um grupo/);
  });
  it("compiles one additive fixed charge per city, before ad valorem and tax, with step rounding on", () => {
    const x = { ...r, ad_valorem: { ativo: true, percentual: 1 }, impostos: { ativo: true, teresina: 2, interior: 22.5, outros: 12 } };
    const rules = toFreightRule(x);
    const ops = rules.operacoes.filter((o) => o.cidade);
    expect(ops.map((o) => [o.cidade, o.uf, o.valor, o.tipo])).toEqual([["PICOS", "PI", 350, "fixo"], ["OEIRAS", "PI", 350, "fixo"], ["PARNAIBA", "PI", 500, "fixo"]]);
    expect(rules.operacoes.some((o) => o.substitui_base)).toBe(false);
    expect(rules.operacoes.slice(0, 3).every((o) => o.tipo === "fixo")).toBe(true);
    expect(rules.metodo).toBe("faixas");
    expect(rules.arredondar_etapas).toBe(true);
    expect(toFreightRule({ ...r, grupos: { ativo: false, itens: [picos] } }).operacoes.some((o) => o.cidade)).toBe(false);
  });
});
