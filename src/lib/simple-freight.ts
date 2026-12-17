import Decimal from "decimal.js";
import type { FreightOperation, FreightRule } from "./freight";

/** Supplier freight rule as the office configures it; compiled into the versioned engine format. */
export type SimpleBand = { inicio: number; fim: number; valor: number };
/** Cities that pay one fixed value per import group (or standalone note) on top of the default method. */
export type CityRef = { cidade: string; uf: string };
export type CityGroup = { nome: string; valor: number; cidades: CityRef[] };
export const cityKey = (c: CityRef) => `${c.cidade.trim().toLowerCase()}|${c.uf.trim().toUpperCase()}`;
export const groupLabel = (g: CityGroup, i: number) => g.nome.trim() || `Grupo ${i + 1}`;
export type SimpleRule = {
  grupos?: { ativo: boolean; itens: CityGroup[] };
  limites_inclusivos?: boolean;
  metodo: "faixa" | "percentual" | "fixo";
  unidade: "kg" | "tonelada" | "percentual";
  faixas: SimpleBand[];
  percentual: number;
  fixo: number;
  ad_valorem: { ativo: boolean; percentual: number };
  impostos: { ativo: boolean; teresina: number; interior: number; outros: number };
};
export const SIMPLE_RULE_NAME = "Regra de Cálculo do Frete";
export const emptySimpleRule = (): SimpleRule => ({ limites_inclusivos: true, metodo: "faixa", unidade: "kg", faixas: [{ inicio: 0, fim: 0, valor: 0 }], percentual: 0, fixo: 0, ad_valorem: { ativo: false, percentual: 0 }, impostos: { ativo: false, teresina: 2, interior: 22.5, outros: 12 }, grupos: { ativo: false, itens: [] } });

/** Null when the groups are complete: each with a value and cities, and no city in two groups. */
export function validateCityGroups(itens: CityGroup[]): string | null {
  if (!itens.length) return "Cadastre ao menos um grupo de cidades";
  const seen = new Map<string, string>();
  for (const [i, g] of itens.entries()) {
    const nome = groupLabel(g, i);
    if (!(Number.isFinite(g.valor) && g.valor > 0)) return `Informe o valor fixo de ${nome}`;
    if (!g.cidades.length) return `Selecione as cidades de ${nome}`;
    for (const c of g.cidades) {
      const k = cityKey(c); const other = seen.get(k);
      if (other) return `${c.cidade}/${c.uf} está em ${other} e em ${nome}`;
      seen.set(k, nome);
    }
  }
  return null;
}

export function validateSimpleRule(r: SimpleRule): string | null {
  if (r.metodo === "faixa") {
    if (!r.faixas.length) return "Cadastre ao menos uma faixa";
    let prev = 0;
    for (const b of [...r.faixas].sort((a, c) => a.inicio - c.inicio)) {
      if (![b.inicio, b.fim, b.valor].every(Number.isFinite) || (r.limites_inclusivos ? b.fim < b.inicio : b.fim <= b.inicio) || b.valor <= 0) return "Complete KM inicial, KM final e valor de cada faixa";
      if (r.unidade === "percentual" && b.valor >= 100) return "Informe o percentual da faixa sobre o valor da NF (maior que zero e menor que 100)";
      if (b.inicio < prev) return `Faixa ${b.inicio}–${b.fim} km sobreposta à anterior`;
      if (b.inicio > prev) return `Intervalo não atendido entre ${prev} e ${b.inicio} km`;
      if (r.limites_inclusivos && (!Number.isInteger(b.inicio) || !Number.isInteger(b.fim))) return "Informe quilômetros inteiros nas faixas";
      prev = b.fim + (r.limites_inclusivos ? 1 : 0);
    }
  }
  if (r.metodo === "percentual" && !(r.percentual > 0 && r.percentual < 100)) return "Informe o percentual sobre o valor da NF";
  if (r.metodo === "fixo" && !(r.fixo > 0)) return "Informe o valor fixo por nota";
  if (r.ad_valorem.ativo && !(r.ad_valorem.percentual > 0 && r.ad_valorem.percentual < 100)) return "Informe o percentual de ad valorem";
  if (r.impostos.ativo) for (const v of [r.impostos.teresina, r.impostos.interior, r.impostos.outros]) if (!(Number.isFinite(v) && v >= 0 && v < 100)) return "Percentuais de imposto devem ficar entre 0 e 99,99";
  if (r.grupos?.ativo) return validateCityGroups(r.grupos.itens);
  return null;
}

/** Engine format: base → ad valorem on NF value → tax "por dentro" on the subtotal, by destination region. */
export function toFreightRule(r: SimpleRule): FreightRule & { simples: SimpleRule } {
  const ops: FreightOperation[] = [];
  // One additive fixed charge per city, first in the order so ad valorem and tax apply over base + fixed value.
  if (r.grupos?.ativo) for (const [i, g] of r.grupos.itens.entries()) for (const c of g.cidades) ops.push({ nome: `Valor fixo — ${groupLabel(g, i)}`, tipo: "fixo", base: "acumulado", valor: g.valor, cidade: c.cidade.trim(), uf: c.uf.trim().toUpperCase(), por_agrupamento: true });
  if (r.ad_valorem.ativo) ops.push({ nome: "Ad valorem", tipo: "percentual", base: "nf", valor: r.ad_valorem.percentual });
  if (r.impostos.ativo) {
    if (r.impostos.teresina > 0) ops.push({ nome: "ISS — Teresina", tipo: "iss", base: "acumulado", valor: r.impostos.teresina, por_dentro: true, regiao: "capital" });
    if (r.impostos.interior > 0) ops.push({ nome: "ICMS — Interior do Piauí", tipo: "icms", base: "acumulado", valor: r.impostos.interior, por_dentro: true, regiao: "interior" });
    if (r.impostos.outros > 0) ops.push({ nome: "ICMS — Outros estados", tipo: "icms", base: "acumulado", valor: r.impostos.outros, por_dentro: true, regiao: "interestadual" });
  }
  const base = { limites_inclusivos: r.limites_inclusivos === true, arredondar_etapas: true, minimo: 0, base_percentual: "nf" as const, base_contratual: 0, operacoes: ops, simples: r };
  if (r.metodo === "faixa") return { ...base, metodo: "faixas", tarifa: 0, faixas: [...r.faixas].sort((a, b) => a.inicio - b.inicio).map((b) => ({ inicio: b.inicio, fim: b.fim, unidade: r.unidade, tarifa: b.valor })) };
  if (r.metodo === "percentual") return { ...base, metodo: "percentual", tarifa: r.percentual, faixas: [] };
  return { ...base, metodo: "fixo", tarifa: r.fixo, faixas: [] };
}

export type Region = "capital" | "interior" | "interestadual";
export function destinationRegion(cidade: string | null | undefined, uf: string | null | undefined): Region {
  const c = (cidade ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  const u = (uf ?? "").trim().toUpperCase();
  if (u === "PI") return c === "teresina" ? "capital" : "interior";
  return "interestadual";
}

/** Same arithmetic as the database engine for rules saved now (every step rounded to 2 decimals), for previews and tests. Returns null total when information is missing. */
export function computeSimpleFreight(r: SimpleRule, x: { peso: number; valor: number; km: number | null; cidade: string; uf: string; cobrarFixoGrupo?: boolean }) {
  const round2 = (d: Decimal) => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  let base: Decimal;
  if (r.metodo === "faixa") {
    if (x.km == null) return { situacao: "aguardando_distancia" as const, total: null };
    const km = x.km;
    if (r.limites_inclusivos && !Number.isInteger(km)) return { situacao: "calculo_pendente" as const, total: null };
    const b = [...r.faixas].sort((a, c) => a.inicio - c.inicio).find((f) => km <= f.fim && (r.limites_inclusivos ? km >= f.inicio : km > f.inicio || (km === 0 && f.inicio === 0)));
    if (!b) return { situacao: "calculo_pendente" as const, total: null };
    base = r.unidade === "percentual" ? new Decimal(x.valor).times(b.valor).div(100) : r.unidade === "kg" ? new Decimal(x.peso).times(b.valor) : new Decimal(x.peso).div(1000).times(b.valor);
  } else if (r.metodo === "percentual") base = new Decimal(x.valor).times(r.percentual).div(100);
  else base = new Decimal(r.fixo);
  base = round2(base);
  // The group's fixed value is added to the method's freight, never replaces it.
  const dest = cityKey({ cidade: x.cidade ?? "", uf: x.uf ?? "" });
  const group = r.grupos?.ativo ? r.grupos.itens.find((g) => g.cidades.some((c) => cityKey(c) === dest)) : undefined;
  const fixo = round2(new Decimal(x.cobrarFixoGrupo === false ? 0 : group?.valor ?? 0));
  const adv = r.ad_valorem.ativo ? round2(new Decimal(x.valor).times(r.ad_valorem.percentual).div(100)) : new Decimal(0);
  const subtotal = base.plus(fixo).plus(adv);
  const region = destinationRegion(x.cidade, x.uf);
  const rate = !r.impostos.ativo ? 0 : region === "capital" ? r.impostos.teresina : region === "interior" ? r.impostos.interior : r.impostos.outros;
  const imposto = rate > 0 ? round2(subtotal.div(new Decimal(1).minus(new Decimal(rate).div(100))).minus(subtotal)) : new Decimal(0);
  return { situacao: "pre_calculado" as const, base: base.toNumber(), fixo_grupo: fixo.toNumber(), ad_valorem: adv.toNumber(), subtotal: subtotal.toNumber(), imposto: imposto.toNumber(), aliquota: rate, regiao: region, total: subtotal.plus(imposto).toNumber() };
}
