import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Map as MapIcon, Route as RouteIcon, Paperclip } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useClientAliases } from "@/hooks/useClientAliases";
import { buildLayout, kmRodado, layoutRows, mergeGroups, moveGroup, splitGroup, unloadingTotal, type MapGroup, type MapMode } from "@/lib/load-layout";
import { loadMapPdf } from "@/lib/load-map-pdf";
import type { MapLines } from "@/lib/load-map";
import { downloadBlob } from "@/lib/occurrence-pdf";
import { CARGA_STATUS_LABEL, fmtBRL, fmtNum } from "@/lib/format";
import { NotaLink } from "@/components/Consulta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const MODE_LABEL: Record<MapMode, string> = { individual: "Individual (uma NF por linha)", cliente: "Agrupada por cliente", personalizado: "Agrupamento personalizado" };

/** Loading sequence and map grouping. Saved in the load; never alters the notes themselves. */
export function MapaEditor({ carga, notas }: { carga: any; notas: any[] }) {
  const { canWrite } = useAuth();
  const qc = useQueryClient();
  const alias = useClientAliases();
  const nome = (n: any) => alias(n.cliente, n.cnpj_destinatario);
  const savedLayout: MapGroup[] = Array.isArray(carga.mapa_layout) ? carga.mapa_layout : [];
  const [mode, setMode] = useState<MapMode>((carga.mapa_modo as MapMode) ?? "individual");
  const [layout, setLayout] = useState<MapGroup[]>(() => buildLayout(mode, notas, savedLayout, nome));
  const [picked, setPicked] = useState<string[]>([]);
  const [desc, setDesc] = useState("");
  const [dirty, setDirty] = useState(false);
  const [common, setCommon] = useState("");
  const [lines, setLines] = useState<MapLines>("20");
  const noteKey = notas.map((n) => n.id).join(",");
  useEffect(() => { if (!dirty) setLayout(buildLayout(mode, notas, savedLayout, nome)); }, [noteKey, carga.mapa_layout]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = (l: MapGroup[]) => { setLayout(l); setDirty(true); };
  const rows = useMemo(() => layoutRows(layout, notas), [layout, notas]);
  const byId = new Map(notas.map((n) => [n.id, n]));
  const save = useMutation({
    mutationFn: async () => { const r = await supabase.rpc("salvar_mapa_carga", { _id: carga.id, _dados: { modo: mode, layout } as any }); if (r.error) throw r.error; },
    onSuccess: () => { toast.success("Sequência e agrupamentos salvos"); setDirty(false); qc.invalidateQueries({ queryKey: ["carga", carga.id] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  async function print() {
    const d = carga.data_prevista_saida ? String(carga.data_prevista_saida).split("-").reverse().join("/") : "";
    const blob = await loadMapPdf({ carga: String(carga.numero), motorista: carga.motoristas?.nome ?? "", placa: carga.placa || carga.veiculos?.placa || "", data: d, conferente: carga.conferente ?? "" }, rows, lines);
    downloadBlob(blob, `mapa-carregamento-${carga.numero}.pdf`);
  }
  const editable = canWrite && carga.situacao === "ativa";
  return <section className="bg-card border rounded-md p-3 mb-4">
    <div className="flex flex-wrap items-end gap-2 mb-3">
      <h2 className="font-semibold mr-auto">Sequência de carregamento e mapa</h2>
      <div><Label className="text-[11px]">Organização do mapa</Label>
        <Select value={mode} onValueChange={(v) => { const m = v as MapMode; setMode(m); change(buildLayout(m, notas, layout, nome)); setPicked([]); }} disabled={!editable}>
          <SelectTrigger aria-label="Organização do mapa" className="h-9 w-64"><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(MODE_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
        </Select></div>
      <div><Label className="text-[11px]">Linhas por página</Label>
        <Select value={lines} onValueChange={(v) => setLines(v as MapLines)}>
          <SelectTrigger aria-label="Linhas por página" className="h-9 w-32"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="10">10 linhas</SelectItem><SelectItem value="15">15 linhas</SelectItem><SelectItem value="20">20 linhas</SelectItem><SelectItem value="auto">Automático</SelectItem></SelectContent>
        </Select></div>
      <Button variant="outline" className="h-9" disabled={!notas.length} onClick={print}><MapIcon className="h-4 w-4 mr-1" />Imprimir Mapa</Button>
      {editable && <Button className="h-9" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Salvando…" : "Salvar sequência"}</Button>}
    </div>
    {editable && mode === "personalizado" && <div className="flex flex-wrap gap-2 items-end mb-2 text-sm">
      <Input aria-label="Descrição do novo grupo" className="h-8 w-64" placeholder="Ex.: Campo Maior, Romaneio 0058" value={desc} onChange={(e) => setDesc(e.target.value)} />
      <Button size="sm" variant="outline" disabled={picked.length < 2} onClick={() => { change(mergeGroups(layout, picked, desc)); setPicked([]); setDesc(""); }}>Agrupar selecionadas ({picked.length})</Button>
    </div>}
    {editable && <div className="flex flex-wrap gap-2 items-end mb-2 text-sm">
      <Input aria-label="Valor unitário comum de descarga" className="h-8 w-40" type="number" min="0" step="0.01" placeholder="Valor unit. comum" value={common} onChange={(e) => setCommon(e.target.value)} />
      <Button size="sm" variant="outline" disabled={common === ""} onClick={() => change(layout.map((g) => ({ ...g, valor_unit: Number(common) })))}>Aplicar a todas as linhas</Button>
    </div>}
    <div className="overflow-auto"><table className="table-erp min-w-max">
      <thead><tr>{mode === "personalizado" && editable && <th />}<th>Seq.</th><th>Destino / identificação</th><th>Notas fiscais</th><th>Fornecedor</th><th className="text-right">Peso</th><th className="text-right">Vol.</th><th>Vlr. unit. descarga</th><th className="text-right">Total descarga</th>{editable && <th />}</tr></thead>
      <tbody>{layout.map((g, i) => { const r = rows[i]!; return <tr key={g.id}>
        {mode === "personalizado" && editable && <td><Checkbox aria-label={`Selecionar linha ${i + 1}`} checked={picked.includes(g.id)} onCheckedChange={(v) => setPicked((p) => v === true ? [...p, g.id] : p.filter((x) => x !== g.id))} /></td>}
        <td>{editable ? <Input aria-label={`Posição da linha ${i + 1}`} className="h-7 w-14" type="number" min="1" defaultValue={i + 1} key={`${g.id}-${i}`} onBlur={(e) => { const t = Number(e.target.value) - 1; if (t !== i) change(moveGroup(layout, i, t)); }} /> : String(i + 1).padStart(2, "0")}</td>
        <td>{editable && mode === "personalizado" ? <Input aria-label={`Descrição da linha ${i + 1}`} className="h-7 w-64" defaultValue={g.descricao} key={g.descricao} onBlur={(e) => { if (e.target.value !== g.descricao) change(layout.map((x) => x.id === g.id ? { ...x, descricao: e.target.value } : x)); }} /> : g.descricao}</td>
        <td className="font-mono">{g.notas.map((id, j) => { const n = byId.get(id); return n ? <span key={id}><NotaLink id={id} numero={n.numero} />{j < g.notas.length - 1 ? ", " : ""}</span> : null; })}</td>
        <td>{r.fornecedor}</td><td className="text-right">{fmtNum(r.peso, 3)}</td><td className="text-right">{fmtNum(r.volumes)}</td>
        <td>{editable ? <Input aria-label={`Valor unitário da linha ${i + 1}`} className="h-7 w-24" type="number" min="0" step="0.01" defaultValue={g.valor_unit ?? ""} key={`${g.id}-${g.valor_unit}`} onBlur={(e) => { const v = e.target.value === "" ? null : Number(e.target.value); if (v !== (g.valor_unit ?? null)) change(layout.map((x) => x.id === g.id ? { ...x, valor_unit: v } : x)); }} /> : g.valor_unit != null ? fmtBRL(g.valor_unit) : "—"}</td>
        <td className="text-right">{g.valor_unit != null ? fmtBRL(g.valor_unit * r.volumes) : "—"}</td>
        {editable && <td className="whitespace-nowrap">
          <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Subir linha ${i + 1}`} disabled={i === 0} onClick={() => change(moveGroup(layout, i, i - 1))}><ArrowUp className="h-3.5 w-3.5" /></Button>
          <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Descer linha ${i + 1}`} disabled={i === layout.length - 1} onClick={() => change(moveGroup(layout, i, i + 1))}><ArrowDown className="h-3.5 w-3.5" /></Button>
          {mode === "personalizado" && g.notas.length > 1 && <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => change(splitGroup(layout, g.id, notas, nome))}>Desagrupar</Button>}
        </td>}
      </tr>; })}
      {!layout.length && <tr><td colSpan={10} className="text-center text-muted-foreground py-4">Carga sem notas.</td></tr>}</tbody>
      <tfoot><tr className="font-semibold"><td colSpan={mode === "personalizado" && editable ? 5 : 4}>Totais — {notas.length} NF em {layout.length} linha(s)</td><td className="text-right">{fmtNum(rows.reduce((s, r) => s + r.peso, 0), 3)}</td><td className="text-right">{fmtNum(rows.reduce((s, r) => s + r.volumes, 0))}</td><td /><td className="text-right">{fmtBRL(unloadingTotal(rows))}</td>{editable && <td />}</tr></tfoot>
    </table></div>
    {dirty && <p className="text-xs text-warning-foreground mt-1">Alterações não salvas. A impressão usa a sequência exibida.</p>}
  </section>;
}

type Registro = { diarias?: number | null; km_inicial?: number | null; km_final?: number | null; litros?: number | null; valor_combustivel?: number | null; data?: string; hora_inicial?: string; hora_final?: string; divergencias?: string };

/** Post-loading record of the paper map, editable after the driver leaves. */
export function RegistroMapa({ carga, notas }: { carga: any; notas: any[] }) {
  const { canWrite } = useAuth();
  const qc = useQueryClient();
  const init: Registro = carga.mapa_registro ?? {};
  const [r, setR] = useState<Registro>(init);
  const [conferente, setConferente] = useState(carga.conferente ?? "");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setR(carga.mapa_registro ?? {}); setConferente(carga.conferente ?? ""); }, [carga.mapa_registro, carga.conferente]);
  const layout: MapGroup[] = buildLayout((carga.mapa_modo as MapMode) ?? "individual", notas, Array.isArray(carga.mapa_layout) ? carga.mapa_layout : []);
  const descarga = unloadingTotal(layoutRows(layout, notas));
  const km = kmRodado(r.km_inicial ?? null, r.km_final ?? null);
  const num = (k: keyof Registro, label: string) => <div><Label className="text-[11px]">{label}</Label><Input aria-label={label} type="number" min="0" step="0.01" className="h-8" disabled={!canWrite} value={(r[k] as number | null | undefined) ?? ""} onChange={(e) => setR({ ...r, [k]: e.target.value === "" ? null : Number(e.target.value) })} /></div>;
  async function save(anexo?: string) {
    if (r.km_inicial != null && r.km_final != null && r.km_final < r.km_inicial) { toast.error("KM final menor que o inicial"); return; }
    setBusy(true);
    const res = await supabase.rpc("salvar_mapa_carga", { _id: carga.id, _dados: { modo: carga.mapa_modo, layout: carga.mapa_layout, conferente, registro: { ...r, km_rodado: km, total_descarga: descarga }, ...(anexo ? { anexo } : {}) } as any });
    setBusy(false);
    if (res.error) toast.error(res.error.message); else { toast.success(anexo ? "Mapa digitalizado anexado" : "Registro do mapa salvo"); qc.invalidateQueries({ queryKey: ["carga", carga.id] }); }
  }
  async function upload(file: File) {
    const { data: u } = await supabase.auth.getUser();
    const path = `mapas/${u.user?.id}/${carga.id}/${Date.now()}-${file.name.replace(/[^\w.\-]/g, "_")}`;
    const up = await supabase.storage.from("ocorrencias").upload(path, file, { contentType: file.type || undefined });
    if (up.error) { toast.error(up.error.message); return; }
    await save(path);
  }
  async function open(path: string) {
    const s = await supabase.storage.from("ocorrencias").createSignedUrl(path, 600);
    if (s.data) window.open(s.data.signedUrl, "_blank"); else toast.error("Não foi possível abrir o arquivo");
  }
  return <section className="bg-card border rounded-md p-3 mb-4">
    <h2 className="font-semibold mb-2">Registro do mapa preenchido (pós-carregamento / viagem)</h2>
    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
      <div><Label className="text-[11px]">Conferente</Label><Input aria-label="Conferente" className="h-8" disabled={!canWrite} value={conferente} onChange={(e) => setConferente(e.target.value)} /></div>
      <div><Label className="text-[11px]">Data</Label><Input aria-label="Data do carregamento" type="date" className="h-8" disabled={!canWrite} value={r.data ?? ""} onChange={(e) => setR({ ...r, data: e.target.value })} /></div>
      <div><Label className="text-[11px]">Horário inicial</Label><Input aria-label="Horário inicial" type="time" className="h-8" disabled={!canWrite} value={r.hora_inicial ?? ""} onChange={(e) => setR({ ...r, hora_inicial: e.target.value })} /></div>
      <div><Label className="text-[11px]">Horário final</Label><Input aria-label="Horário final" type="time" className="h-8" disabled={!canWrite} value={r.hora_final ?? ""} onChange={(e) => setR({ ...r, hora_final: e.target.value })} /></div>
      {num("diarias", "Diárias (R$)")}
      {num("km_inicial", "KM inicial")}
      {num("km_final", "KM final")}
      <div><Label className="text-[11px]">KM rodado</Label><div className="h-8 flex items-center text-sm font-semibold">{km == null ? "—" : fmtNum(km)}</div></div>
      {num("litros", "Quantidade de litros")}
      {num("valor_combustivel", "Valor do combustível (R$)")}
      <div><Label className="text-[11px]">Total de descarga</Label><div className="h-8 flex items-center text-sm font-semibold">{fmtBRL(descarga)}</div></div>
    </div>
    <div className="mt-2"><Label className="text-[11px]">Divergências e observações</Label><Textarea aria-label="Divergências e observações" disabled={!canWrite} value={r.divergencias ?? ""} onChange={(e) => setR({ ...r, divergencias: e.target.value })} /></div>
    <p className="text-[11px] text-muted-foreground mt-1">Valores unitários de descarga ficam em cada linha da sequência acima. Estes dados podem ser preenchidos depois da saída do motorista.</p>
    <div className="flex flex-wrap gap-2 mt-2 items-center">
      {canWrite && <Button size="sm" disabled={busy || carga.situacao !== "ativa"} onClick={() => save()}>Salvar registro</Button>}
      {canWrite && carga.situacao === "ativa" && <label className="text-sm underline cursor-pointer inline-flex items-center gap-1"><Paperclip className="h-3.5 w-3.5" />Anexar mapa digitalizado
        <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f); }} /></label>}
      {(carga.mapa_anexos ?? []).map((p: string, i: number) => <Button key={p} size="sm" variant="outline" className="h-7 text-xs" onClick={() => open(p)}>Mapa digitalizado {i + 1}</Button>)}
    </div>
  </section>;
}

/** Explicit dispatch; printing the map never changes the status. */
export function ColocarEmRotaButton({ carga, notas }: { carga: any; notas: any[] }) {
  const { canWrite } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const m = useMutation({
    mutationFn: async () => {
      if (!carga.motorista_id || !carga.veiculo_id) throw new Error("Defina motorista e veículo antes de colocar em rota");
      const { error } = await supabase.from("cargas").update({ status: "em_rota" }).eq("id", carga.id);
      if (error) throw error;
      await supabase.from("notas_fiscais").update({ status: "em_rota" }).eq("carga_id", carga.id).in("status", ["separacao", "carregamento"]);
      await supabase.from("historico").insert({ entidade: "carga", entidade_id: carga.id, acao: "status", descricao: `Carga #${carga.numero} → ${CARGA_STATUS_LABEL.em_rota}` });
    },
    onSuccess: () => { toast.success(`Carga #${carga.numero} em rota — disponível ao motorista`); setOpen(false); qc.invalidateQueries(); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!canWrite || carga.situacao !== "ativa" || !["separacao", "carregamento"].includes(carga.status)) return null;
  return <>
    <Button size="sm" className="h-7 text-xs" disabled={!notas.length} onClick={() => setOpen(true)}><RouteIcon className="h-3.5 w-3.5 mr-1" />Colocar em Rota</Button>
    <Dialog open={open} onOpenChange={(v) => !m.isPending && setOpen(v)}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Colocar a carga #{carga.numero} em rota?</DialogTitle></DialogHeader>
        <p className="text-sm">{notas.length} nota(s) ficarão em rota e a carga aparecerá no Portal do Motorista. Cargas em rota não podem ser excluídas.</p>
        <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Voltar</Button><Button disabled={m.isPending} onClick={() => m.mutate()}>Confirmar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}

/** Internal freight revenue and trip expenses for finance users; pending rules are shown as pending, never as zero. */
export function FinanceiroCarga({ carga, notas }: { carga: any; notas: any[] }) {
  const { canFinance } = useAuth();
  const { data = [] } = useQuery({
    queryKey: ["carga-financeiro", carga.id, notas.length], enabled: canFinance && notas.length > 0,
    queryFn: async () => (await supabase.from("financeiro").select("nota_fiscal_id,valor_frete,calculos_frete(total)").in("nota_fiscal_id", notas.map((n) => n.id))).data ?? [],
  });
  if (!canFinance) return null;
  const byNote = new Map(data.map((f: any) => [f.nota_fiscal_id, f]));
  const val = (id: string) => { const f: any = byNote.get(id); return f && f.calculos_frete?.total != null ? Number(f.valor_frete) : null; };
  const sup = new Map<string, { total: number; pend: number }>();
  for (const n of notas) { const k = n.fornecedor || "—"; const s = sup.get(k) ?? { total: 0, pend: 0 }; const v = val(n.id); if (v == null) s.pend++; else s.total += v; sup.set(k, s); }
  const pend = notas.filter((n) => val(n.id) == null).length;
  const total = notas.reduce((s, n) => s + (val(n.id) ?? 0), 0);
  const reg = carga.mapa_registro ?? {};
  const layout = buildLayout((carga.mapa_modo as MapMode) ?? "individual", notas, Array.isArray(carga.mapa_layout) ? carga.mapa_layout : []);
  const descarga = unloadingTotal(layoutRows(layout, notas));
  return <section className="bg-card border rounded-md p-3 mb-4">
    <h2 className="font-semibold mb-2">Financeiro interno da carga</h2>
    <div className="grid sm:grid-cols-2 gap-4 text-sm">
      <div><h3 className="font-semibold text-success mb-1">Receitas de frete</h3>
        <table className="table-erp w-full"><thead><tr><th>Fornecedor</th><th className="text-right">Frete</th></tr></thead><tbody>
          {[...sup].map(([k, s]) => <tr key={k}><td>{k}</td><td className="text-right">{fmtBRL(s.total)}{s.pend ? <span className="text-warning-foreground text-xs"> + {s.pend} NF com cálculo pendente</span> : ""}</td></tr>)}
        </tbody><tfoot><tr className="font-semibold"><td>Total da carga</td><td className="text-right">{fmtBRL(total)}{pend ? <span className="text-warning-foreground text-xs block">Incompleto: {pend} NF com cálculo pendente</span> : ""}</td></tr></tfoot></table>
        <details className="mt-1"><summary className="text-xs cursor-pointer">Frete por nota</summary>
          <ul className="text-xs">{notas.map((n) => <li key={n.id}>NF {n.numero}: {val(n.id) == null ? "Cálculo pendente" : fmtBRL(val(n.id))}</li>)}</ul></details>
      </div>
      <div><h3 className="font-semibold text-destructive mb-1">Despesas operacionais</h3>
        <table className="table-erp w-full"><tbody>
          <tr><td>Descarga</td><td className="text-right">{fmtBRL(descarga)}</td></tr>
          <tr><td>Diárias</td><td className="text-right">{reg.diarias != null ? fmtBRL(reg.diarias) : "Não registrado"}</td></tr>
          <tr><td>Combustível</td><td className="text-right">{reg.valor_combustivel != null ? fmtBRL(reg.valor_combustivel) : "Não registrado"}</td></tr>
        </tbody><tfoot><tr className="font-semibold"><td>Total de despesas</td><td className="text-right">{fmtBRL(descarga + Number(reg.diarias || 0) + Number(reg.valor_combustivel || 0))}</td></tr></tfoot></table>
      </div>
    </div>
  </section>;
}
