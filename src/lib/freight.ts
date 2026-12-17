export interface FreightBand { inicio: number; fim: number; unidade: "kg" | "tonelada" | "fixo" | "percentual"; tarifa: number }
export interface FreightOperation { regiao?: "capital" | "interior" | "interestadual"; nome: string; tipo: "percentual" | "fixo" | "minimo" | "icms" | "iss"; base: "nf" | "frete" | "acumulado" | "contratual"; valor: number; por_dentro?: boolean; cidade?: string; uf?: string; habilitado?: boolean; substitui_base?: boolean; por_agrupamento?: boolean }
export interface FreightRule { limites_inclusivos?: boolean; /** Rounds the base and each step to 2 decimals; set on new saves, absent on legacy snapshots. */ arredondar_etapas?: boolean; metodo: "kg" | "tonelada" | "percentual" | "fixo" | "faixas"; tarifa: number; minimo: number; base_percentual: "nf" | "contratual"; base_contratual: number; faixas: FreightBand[]; operacoes: FreightOperation[] }
export const emptyFreightRule = (): FreightRule => ({ limites_inclusivos: true, metodo: "kg", tarifa: 0, minimo: 0, base_percentual: "nf", base_contratual: 0, faixas: [], operacoes: [] });
export function validateFreightRule(rule: FreightRule): string | null {
  if (rule.metodo !== "faixas" && (!Number.isFinite(rule.tarifa) || rule.tarifa <= 0)) return "Informe a tarifa contratual";
  if (rule.metodo === "faixas") {
    if (!rule.faixas.length) return "Cadastre as faixas";
    let previous = 0;
    for (const b of [...rule.faixas].sort((a,b)=>a.inicio-b.inicio)) {
      if (b.inicio !== previous) return "Faixas sobrepostas ou com intervalo não coberto";
      if (![b.inicio,b.fim,b.tarifa].every(Number.isFinite) || (rule.limites_inclusivos ? b.fim < b.inicio : b.fim <= b.inicio) || b.tarifa <= 0) return "Complete as faixas e tarifas";
      if (b.unidade === "percentual" && b.tarifa >= 100) return "Informe o percentual da faixa sobre o valor da NF (maior que zero e menor que 100)";
      if (rule.limites_inclusivos && (!Number.isInteger(b.inicio) || !Number.isInteger(b.fim))) return "Informe quilômetros inteiros nas faixas";
      previous = b.fim + (rule.limites_inclusivos ? 1 : 0);
    }
  }
  if (rule.operacoes.some(o=>o.tipo==="icms" && o.habilitado !== false) && rule.operacoes.some(o=>o.tipo==="iss" && o.habilitado !== false)) return "Configure ICMS ou ISS, não ambos";
  for (const op of rule.operacoes) {
    if (!op.nome.trim() || !Number.isFinite(op.valor) || op.valor <= 0) return "Complete os adicionais e tributos";
    if ((op.tipo==="icms" || op.tipo==="iss" || op.por_dentro) && op.valor >= 100) return "Percentual inválido";
    if (op.substitui_base && (op.tipo !== "fixo" || !op.cidade?.trim() || !op.uf?.trim())) return "Substituição requer tarifa fixa, cidade e UF";
  }
  return null;
}
export function pendingFreightLabel(state: string) { return ["sem_tabela", "aguardando_distancia", "calculo_pendente"].includes(state) ? "PENDENTE DE CONFIGURAÇÃO" : FREIGHT_STATES[state] ?? state; }
export const FREIGHT_STATES: Record<string,string> = { sem_tabela:"Sem tabela de frete",aguardando_distancia:"Aguardando distância",calculo_pendente:"Cálculo pendente",pre_calculado:"Pré-calculado",aguardando_conferencia:"Entregue — conferir financeiro",conferido:"Conferido",pronto_faturamento:"Pronto para faturamento",faturado:"Faturado",aprovacao_revertida:"Aprovação revertida" };
export function nextBandStart(bands: { fim: number }[]): number {
  const last = bands.at(-1);
  return last ? last.fim + 1 : 0;
}

/** Converts a legacy draft only; saved versions remain untouched. */
export function integerBandDraft<T extends { inicio: number; fim: number }>(bands: T[], inclusive: boolean): T[] {
  const sorted = [...bands].sort((a, b) => a.inicio - b.inicio);
  return sorted.map((band, index) => {
    const previous = sorted[index - 1];
    return !inclusive && previous && band.inicio === previous.fim ? { ...band, inicio: previous.fim + 1 } : { ...band };
  });
}
