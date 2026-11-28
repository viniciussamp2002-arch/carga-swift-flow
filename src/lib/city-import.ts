/** City/distance spreadsheet rules: one row per city and UF (origin Teresina/PI), matched by normalized name. */
export const normCity = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toUpperCase();
export type CityRow = { cidade: string; uf: string; km: number };
export type CityPlan = { inserir: CityRow[]; atualizar: (CityRow & { id: string; anterior: number })[]; iguais: number; invalidas: { linha: number; motivo: string }[] };

const pick = (r: Record<string, unknown>, keys: string[]) => { for (const k of Object.keys(r)) if (keys.includes(normCity(k))) return r[k]; return undefined; };

export function planCityImport(raw: Record<string, unknown>[], existing: { id: string; cidade: string; uf: string; km: number }[]): CityPlan {
  const plan: CityPlan = { inserir: [], atualizar: [], iguais: 0, invalidas: [] };
  const byKey = new Map(existing.map((e) => [`${normCity(e.cidade)}|${e.uf.trim().toUpperCase()}`, e]));
  const seen = new Set<string>();
  raw.forEach((r, i) => {
    const linha = i + 2;
    const cidade = String(pick(r, ["CIDADE", "MUNICIPIO"]) ?? "").trim();
    const uf = String(pick(r, ["UF", "ESTADO"]) ?? "").trim().toUpperCase();
    const kmRaw = pick(r, ["DISTANCIA (KM)", "DISTANCIA", "KM", "DISTANCIA KM"]);
    if (!cidade && !uf && (kmRaw === undefined || kmRaw === "")) return;
    if (!cidade) return plan.invalidas.push({ linha, motivo: "Cidade vazia" });
    if (!/^[A-Z]{2}$/.test(uf)) return plan.invalidas.push({ linha, motivo: "UF inválida" });
    if (kmRaw === undefined || kmRaw === "" || kmRaw === null) return plan.invalidas.push({ linha, motivo: "Distância vazia (não substitui valor existente)" });
    const km = typeof kmRaw === "number" ? kmRaw : Number(String(kmRaw).replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(km) || km < 0) return plan.invalidas.push({ linha, motivo: "Distância inválida" });
    const key = `${normCity(cidade)}|${uf}`;
    if (seen.has(key)) return plan.invalidas.push({ linha, motivo: "Cidade repetida na planilha" });
    seen.add(key);
    const finalKm = normCity(cidade) === "TERESINA" && uf === "PI" ? 0 : km;
    const ex = byKey.get(key);
    if (!ex) plan.inserir.push({ cidade, uf, km: finalKm });
    else if (Number(ex.km) !== finalKm) plan.atualizar.push({ id: ex.id, cidade: ex.cidade, uf: ex.uf, km: finalKm, anterior: Number(ex.km) });
    else plan.iguais++;
  });
  return plan;
}
