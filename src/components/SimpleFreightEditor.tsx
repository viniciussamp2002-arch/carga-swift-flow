import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { emptySimpleRule, SIMPLE_RULE_NAME, toFreightRule, validateSimpleRule, type SimpleRule } from "@/lib/simple-freight";
import { integerBandDraft, nextBandStart } from "@/lib/freight";
import { fmtBRL } from "@/lib/format";
import { CityGroupsDialog } from "@/components/CityGroupsDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const latestPerName = (rows: any[]) => { const m = new Map<string, any>(); for (const r of rows) { const c = m.get(r.nome); if (!c || r.versao > c.versao) m.set(r.nome, r); } return [...m.values()]; };

/** "Regra de Cálculo do Frete": shows only the fields of the chosen method; every save is a new immutable version. */
export function SimpleFreightEditor({ fornecedorId }: { fornecedorId: string }) {
  const qc = useQueryClient();
  const { data: versions = [] } = useQuery({ queryKey: ["freight-versions", fornecedorId], queryFn: async () => { const r = await supabase.from("tabelas_frete").select("*").eq("fornecedor_id", fornecedorId).order("versao", { ascending: false }); if (r.error) throw r.error; return r.data; } });
  const { data: cities = [] } = useQuery({ queryKey: ["distancias"], queryFn: async () => { const r = await supabase.from("distancias").select("id,cidade,uf,km").order("cidade"); if (r.error) throw r.error; return r.data; } });
  const current = latestPerName(versions).find((v) => v.nome === SIMPLE_RULE_NAME);
  const [rule, setRule] = useState<SimpleRule>(emptySimpleRule);
  useEffect(() => { const s = (current?.regras as any)?.simples; if (s) setRule({ ...emptySimpleRule(), ...s, limites_inclusivos: true, faixas: integerBandDraft(s.faixas, s.limites_inclusivos === true) }); }, [current?.id]);
  const [busy, setBusy] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const grupos = rule.grupos ?? { ativo: false, itens: [] };
  const groupCities = grupos.itens.reduce((s, g) => s + g.cidades.length, 0);
  const [sim, setSim] = useState({ city: "", peso: "1000", valor: "1000" });
  const [result, setResult] = useState<any>(null);
  const others = latestPerName(versions).filter((v) => v.nome !== SIMPLE_RULE_NAME && v.ativo);
  const n = (label: string, value: number, on: (v: number) => void, step = "0.01") => <div><Label className="text-[11px]">{label}</Label><Input aria-label={label} type="number" min="0" step={step} className="h-9" value={Number.isFinite(value) && value !== 0 ? value : ""} onChange={(e) => on(Number(e.target.value))} /></div>;
  const yesNo = (label: string, v: boolean, on: (v: boolean) => void) => <div><Label className="text-[11px]">{label}</Label><div className="flex gap-1">{[true, false].map((x) => <Button key={String(x)} type="button" size="sm" variant={v === x ? "default" : "outline"} onClick={() => on(x)}>{x ? "Sim" : "Não"}</Button>)}</div></div>;
  async function save() {
    const err = validateSimpleRule(rule);
    if (err) { toast.error(err); return; }
    setBusy(true);
    try {
      const r = await supabase.from("tabelas_frete").insert({ fornecedor_id: fornecedorId, nome: SIMPLE_RULE_NAME, inicio: "2000-01-01", ativo: true, regras: toFreightRule(rule) as any });
      if (r.error) throw r.error;
      // regras antigas ativas ficam preservadas como versão inativa, para não haver duas regras concorrentes
      for (const o of others) { const x = await supabase.from("tabelas_frete").insert({ fornecedor_id: fornecedorId, nome: o.nome, inicio: o.inicio, fim: o.fim, ativo: false, regras: o.regras }); if (x.error) throw x.error; }
      toast.success("Regra de frete salva (nova versão). Cobranças já enviadas não são recalculadas.");
      qc.invalidateQueries({ queryKey: ["freight-versions", fornecedorId] });
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  }
  async function simulate() {
    const err = validateSimpleRule(rule);
    if (err) { toast.error(err); return; }
    if (!sim.city) { toast.error("Escolha a cidade"); return; }
    const r = await supabase.rpc("simular_frete_cidade", { _regras: toFreightRule(rule) as any, _cidade: sim.city, _peso: Number(sim.peso), _valor: Number(sim.valor) });
    if (r.error) toast.error(r.error.message); else setResult(r.data);
  }
  const [recalc, setRecalc] = useState<{ total: number; calculadas: number; pendentes: number; motivos: Record<string, number>; calculadasAntes?: boolean } | null>(null);
  async function recalculatePending() {
    setBusy(true);
    try {
      const r = await supabase.rpc("recalcular_fretes_pendentes", { _fornecedor: fornecedorId });
      if (r.error) throw r.error;
      const d = r.data as any;
      setRecalc(d);
      if (d.total === 0) toast.info("Nenhuma nota pendente de cálculo para este fornecedor.");
      else if (d.pendentes === 0) toast.success(`${d.calculadas} nota(s) calculada(s) com a regra atual.`);
      else toast.warning(`${d.calculadas} nota(s) calculada(s); ${d.pendentes} continuam pendentes.`);
      qc.invalidateQueries();
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  }
  async function recalculateCalculated() {
    if (!window.confirm("Recalcular com a regra salva as notas deste fornecedor que já têm frete calculado?\n\nNotas conferidas, faturadas ou em cobrança não mudam.")) return;
    setBusy(true);
    try {
      const r = await supabase.rpc("recalcular_fretes_calculados", { _fornecedor: fornecedorId });
      if (r.error) throw r.error;
      const d = r.data as any;
      setRecalc({ ...d, calculadasAntes: true });
      if (d.total === 0) toast.info("Nenhuma nota já calculada em aberto para este fornecedor.");
      else if (d.pendentes === 0) toast.success(`${d.calculadas} nota(s) recalculada(s) com a regra atual.`);
      else toast.warning(`${d.calculadas} nota(s) recalculada(s); ${d.pendentes} ficaram pendentes.`);
      qc.invalidateQueries();
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  }
  const legacyGroups = !!current && Array.isArray((current.regras as any)?.operacoes) && (current.regras as any).operacoes.some((o: any) => o?.substitui_base === true && String(o?.nome ?? "").startsWith("Valor fixo — "));
  const setBand = (i: number, patch: Partial<SimpleRule["faixas"][number]>) => setRule({ ...rule, faixas: rule.faixas.map((b, j) => (j === i ? { ...b, ...patch } : b)) });
  return <section className="space-y-3 border-t pt-4">
    <div className="flex flex-wrap items-baseline gap-2"><h2 className="font-bold">Regra de Cálculo do Frete</h2>
      <span className="text-xs text-muted-foreground">{current ? `Versão ${current.versao} · salva em ${new Date(current.created_at).toLocaleDateString("pt-BR")}` : "Sem regra cadastrada — o frete fica pendente"}</span></div>
    <div><Label className="text-[11px]">Método de cálculo</Label><div className="flex flex-wrap gap-1">
      {([["faixa", "Faixa de quilometragem"], ["percentual", "Percentual sobre a NF"], ["fixo", "Valor fixo"]] as const).map(([k, l]) => <Button key={k} type="button" size="sm" variant={rule.metodo === k ? "default" : "outline"} onClick={() => setRule({ ...rule, metodo: k })}>{l}</Button>)}
    </div></div>
    {rule.metodo === "faixa" && <div className="space-y-2">
      <div><Label className="text-[11px]">Unidade de cobrança</Label><div className="flex flex-wrap gap-1">{([["kg", "Por quilo"], ["tonelada", "Por tonelada"], ["percentual", "Por percentual"]] as const).map(([k, l]) => <Button key={k} type="button" size="sm" variant={rule.unidade === k ? "default" : "outline"} onClick={() => setRule({ ...rule, unidade: k })}>{l}</Button>)}</div></div>
      {rule.unidade === "percentual" && <p className="text-xs text-muted-foreground">A quilometragem define a faixa; o percentual dessa faixa incide sobre o valor da nota fiscal, não sobre o peso.</p>}
      <p className="text-xs text-muted-foreground">Pode deixar espaços entre as faixas. Distâncias sem faixa ficam com cálculo pendente; faixas não podem se sobrepor.</p>
      <table className="table-erp"><thead><tr><th>KM inicial</th><th>KM final</th><th>{rule.unidade === "percentual" ? "Percentual sobre o valor da NF (%)" : `Valor por ${rule.unidade === "kg" ? "quilo" : "tonelada"} (R$)`}</th><th /></tr></thead><tbody>
        {rule.faixas.map((b, i) => <tr key={i}>
          <td><Input aria-label={`KM inicial da faixa ${i + 1}`} type="number" min="0" step="1" className="h-8 w-28" value={b.inicio} onChange={(e) => setBand(i, { inicio: Number(e.target.value) })} /></td>
          <td><Input aria-label={`KM final da faixa ${i + 1}`} type="number" min="0" step="1" className="h-8 w-28" value={b.fim || ""} onChange={(e) => setBand(i, { fim: Number(e.target.value) })} /></td>
          <td><Input aria-label={`${rule.unidade === "percentual" ? "Percentual" : "Valor"} da faixa ${i + 1}`} type="number" min="0" step="0.0001" className="h-8 w-32" value={b.valor || ""} onChange={(e) => setBand(i, { valor: Number(e.target.value) })} /></td>
          <td><Button size="icon" variant="ghost" aria-label={`Remover faixa ${i + 1}`} onClick={() => setRule({ ...rule, faixas: rule.faixas.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button></td>
        </tr>)}
      </tbody></table>
      <Button size="sm" variant="outline" onClick={() => setRule({ ...rule, faixas: [...rule.faixas, { inicio: nextBandStart(rule.faixas), fim: 0, valor: 0 }] })}><Plus className="h-4 w-4 mr-1" />Adicionar faixa</Button>
    </div>}
    {rule.metodo === "percentual" && <div className="max-w-xs">{n("Percentual sobre o valor da NF (%)", rule.percentual, (v) => setRule({ ...rule, percentual: v }))}</div>}
    {rule.metodo === "fixo" && <div className="max-w-xs">{n("Valor fixo por nota fiscal (R$)", rule.fixo, (v) => setRule({ ...rule, fixo: v }))}</div>}
    <div className="grid sm:grid-cols-2 gap-3">
      <div className="space-y-2">{yesNo("Possui ad valorem?", rule.ad_valorem.ativo, (v) => setRule({ ...rule, ad_valorem: { ...rule.ad_valorem, ativo: v } }))}
        {rule.ad_valorem.ativo && <div className="max-w-xs">{n("Ad valorem — % sobre o valor da NF", rule.ad_valorem.percentual, (v) => setRule({ ...rule, ad_valorem: { ...rule.ad_valorem, percentual: v } }))}</div>}</div>
      <div className="space-y-2">{yesNo("Incluir imposto no cálculo do frete?", rule.impostos.ativo, (v) => setRule({ ...rule, impostos: { ...rule.impostos, ativo: v } }))}
        {rule.impostos.ativo && <div className="grid grid-cols-3 gap-2">
          {n("Teresina — ISS (%)", rule.impostos.teresina, (v) => setRule({ ...rule, impostos: { ...rule.impostos, teresina: v } }))}
          {n("Interior do Piauí — ICMS (%)", rule.impostos.interior, (v) => setRule({ ...rule, impostos: { ...rule.impostos, interior: v } }))}
          {n("Outros estados — ICMS (%)", rule.impostos.outros, (v) => setRule({ ...rule, impostos: { ...rule.impostos, outros: v } }))}
        </div>}
        {rule.impostos.ativo && <p className="text-[11px] text-muted-foreground">Imposto por dentro: total = subtotal ÷ (1 − alíquota). Confirme os percentuais conforme o contrato do fornecedor.</p>}</div>
    </div>
    <div className="space-y-2">{yesNo("Possui valor fixo por grupo de cidades?", grupos.ativo, (v) => { setRule({ ...rule, grupos: { ...grupos, ativo: v } }); if (v && !grupos.itens.length) setGroupsOpen(true); })}
      {grupos.ativo && <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => setGroupsOpen(true)}><MapPin className="h-4 w-4 mr-1" />Configurar grupos de cidades</Button>
        <span className="text-xs text-muted-foreground">{grupos.itens.length ? `${grupos.itens.length} grupo(s) · ${groupCities} cidade(s). O valor é somado ao frete do método de cálculo. Vale depois de salvar a regra.` : "Nenhum grupo configurado"}</span>
      </div>}
      {grupos.ativo && legacyGroups && <p role="alert" className="text-xs text-warning-tint-foreground">A versão salva ainda troca o frete pelo valor fixo do grupo. Clique em Salvar regra para o valor fixo passar a ser somado ao frete.</p>}</div>
    {groupsOpen && <CityGroupsDialog initial={grupos.itens} cities={cities} onClose={() => setGroupsOpen(false)} onConfirm={(itens) => { setRule({ ...rule, grupos: { ativo: true, itens } }); setGroupsOpen(false); }} />}
    {others.length > 0 && <p className="text-xs text-warning-tint-foreground">Existe(m) {others.length} tabela(s) antiga(s) ativa(s); ao salvar, elas ficam preservadas como inativas.</p>}
    <div className="flex flex-wrap items-center gap-2">
      <Button disabled={busy} onClick={save}>{busy ? "Salvando…" : "Salvar regra"}</Button>
      <Button variant="outline" disabled={busy || !current} onClick={recalculatePending}><RefreshCw className="h-4 w-4 mr-1" />Recalcular notas pendentes</Button>
      <Button variant="outline" disabled={busy || !current} onClick={recalculateCalculated}><RefreshCw className="h-4 w-4 mr-1" />Recalcular notas já calculadas</Button>
      <span className="text-[11px] text-muted-foreground">Os dois usam a regra salva. O primeiro só calcula notas ainda sem valor de frete; o segundo refaz as que já têm valor. Notas conferidas, faturadas ou em cobrança nunca mudam.</span>
    </div>
    {recalc && <div role="status" aria-label="Resultado do recálculo" className="text-sm border-l-4 border-brand-accent pl-3">
      <p className="font-semibold">{recalc.calculadasAntes ? (recalc.total === 0 ? "Nenhuma nota já calculada em aberto." : `${recalc.calculadas} de ${recalc.total} nota(s) já calculada(s) recalculada(s).`) : recalc.total === 0 ? "Nenhuma nota pendente de cálculo." : `${recalc.calculadas} de ${recalc.total} nota(s) pendente(s) calculada(s).`}</p>
      {Object.entries(recalc.motivos ?? {}).map(([m, q]) => <p key={m}>{q} nota(s) continuam pendentes: {m}</p>)}
    </div>}
    <div className="border-t pt-3 grid sm:grid-cols-4 gap-2 items-end">
      <div><Label className="text-[11px]">Cidade da simulação</Label><select aria-label="Cidade da simulação" className="h-9 w-full border rounded px-2 bg-background" value={sim.city} onChange={(e) => setSim({ ...sim, city: e.target.value })}><option value="">Escolha…</option>{cities.map((c) => <option key={c.id} value={c.id}>{c.cidade}/{c.uf} · {c.km} km</option>)}</select></div>
      <div><Label className="text-[11px]">Peso (kg)</Label><Input aria-label="Peso da simulação" type="number" className="h-9" value={sim.peso} onChange={(e) => setSim({ ...sim, peso: e.target.value })} /></div>
      <div><Label className="text-[11px]">Valor da NF (R$)</Label><Input aria-label="Valor da NF da simulação" type="number" className="h-9" value={sim.valor} onChange={(e) => setSim({ ...sim, valor: e.target.value })} /></div>
      <Button variant="outline" onClick={simulate}>Simular</Button>
    </div>
    {result && <div role="status" className="text-sm border-l-4 border-brand-accent pl-3">
      <p>{result.destino} · {result.distancia ?? "—"} km</p>
      <p>Frete base: {result.base == null ? "Pendente" : fmtBRL(result.base)}{result.adicionais ? ` · Valor fixo do grupo: ${fmtBRL(result.adicionais)}` : ""} · Ad valorem: {fmtBRL(result.ad_valorem ?? 0)} · Imposto: {fmtBRL(result.tributos ?? 0)}</p>
      <p className="font-semibold">Total: {result.total == null ? `Cálculo pendente${result.erro ? ` — ${result.erro}` : ""}` : fmtBRL(result.total)}</p>
    </div>}
  </section>;
}
