import { useSupplierNames } from "@/hooks/useSupplierNames";
import { Fragment, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { DndContext, PointerSensor, KeyboardSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NotaLink } from "@/components/Consulta";
import { PlanejarDialog, planejarNotas, usePlanejamentos, type Planejamento } from "@/components/Planning";
import { useClientAliases } from "@/hooks/useClientAliases";
import { useAuth } from "@/hooks/useAuth";
import { fmtDate, fmtKg, fmtNum } from "@/lib/format";
import { orderedCities, planLayout, planTotals, planTree, splitRomaneios, withWholeRomaneios, type PlanNote } from "@/lib/planning";
import { PLAN_PRINT_COLUMNS, printPlans } from "@/lib/planning-print";
import { PrintColumnsDialog, usePrintColumns } from "@/components/PrintColumns";
import { toast } from "sonner";
import { PedidosAnexados, usePedidosReservados } from "@/components/PedidoReservas";
import { ChevronDown, ChevronRight, GripVertical, Merge, Plus, Printer, Send, Trash2 } from "lucide-react";

/** Planning area of Montagem de Cargas: free edits, no justification; only "Enviar para Separação" creates the official load. */
export function PlanningBoard({ focus }: { focus?: string | undefined }) {
  const { canWrite } = useAuth();
  const alias = useClientAliases();
  const supplierName = useSupplierNames();
  const name = (n: PlanNote) => alias(n.cliente ?? "", n.cnpj_destinatario ?? null);
  const { data: planos = [], isPending } = usePlanejamentos();
  const [open, setOpen] = useState<Set<string>>(new Set(focus ? [focus] : []));
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const [novo, setNovo] = useState(false);
  const { data: pedidos = [] } = usePedidosReservados();
  const pedidosDe = (id: string) => pedidos.filter((x) => x.planejamento_id === id).length;
  useEffect(() => { if (focus) setOpen((s) => new Set(s).add(focus)); }, [focus]);
  const printCols = usePrintColumns("planejamentos-lista", PLAN_PRINT_COLUMNS);
  const print = (list: Planejamento[]) => printCols.ask(() => { if (!list.length) return; if (!printPlans(list, name, supplierName, printCols.selected)) toast.error("Permita pop-ups para imprimir"); });
  const toggle = (set: Set<string>, id: string) => { const s = new Set(set); if (s.has(id)) s.delete(id); else s.add(id); return s; };

  return <div>
    <div className="mb-2 flex flex-wrap items-center gap-2">
      {canWrite && <Button size="sm" className="h-8" onClick={() => setNovo(true)}><Plus className="h-4 w-4 mr-1" />Novo planejamento</Button>}
      <PrintColumnsDialog cols={printCols} />
      <Button size="sm" variant="outline" className="h-8" disabled={!marked.size} onClick={() => print(planos.filter((p) => marked.has(p.id)))}><Printer className="h-4 w-4 mr-1" />Imprimir selecionados{marked.size ? ` (${marked.size})` : ""}</Button>
      <Button size="sm" variant="outline" className="h-8" disabled={!planos.length} onClick={() => print(planos)}><Printer className="h-4 w-4 mr-1" />Imprimir todos</Button>
      <span className="text-xs text-muted-foreground">Para incluir notas, selecione-as em Depósito, Agendamentos ou Rancheiro e use <b>Planejar</b>.</span>
    </div>
    <div className="bg-card border rounded-md overflow-auto max-h-[calc(100vh-230px)]">
      <table className="table-erp">
        <thead><tr><th className="w-8" /><th className="w-8" /><th>Nº</th><th>Identificação</th><th>Cidades</th><th className="text-right">Clientes</th><th className="text-right">NFs</th><th className="text-right">Peso</th><th className="text-right">Volumes</th><th>Criado em</th><th>Observações</th><th>Ações</th></tr></thead>
        <tbody>
          {planos.map((p) => { const t = planTotals(p.notas); const isOpen = open.has(p.id); return <Fragment key={p.id}>
            <tr className={isOpen ? "bg-accent/40" : ""}>
              <td><Checkbox aria-label={`Selecionar planejamento ${p.numero} para impressão`} checked={marked.has(p.id)} onCheckedChange={() => setMarked(toggle(marked, p.id))} /></td>
              <td><Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`${isOpen ? "Recolher" : "Abrir"} planejamento ${p.numero}`} onClick={() => setOpen(toggle(open, p.id))}>{isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</Button></td>
              <td className="font-mono font-semibold">{p.numero}</td>
              <td>{p.identificacao || "—"}</td>
              <td className="max-w-[320px]"><span title={orderedCities(p.notas, p.sequencia).join(" → ")} className="line-clamp-2">{orderedCities(p.notas, p.sequencia).join(" → ") || "—"}</span></td>
              <td className="text-right">{t.clientes}</td><td className="text-right">{t.notas}{pedidosDe(p.id) > 0 && <span className="pedido-tag ml-1" title="Pedidos do Rancheiro anexados, ainda sem nota">+{pedidosDe(p.id)} ped.</span>}</td><td className="text-right">{fmtKg(t.peso)}</td><td className="text-right">{fmtNum(t.volumes)}</td>
              <td title={p.created_by_nome ?? ""}>{fmtDate(p.created_at)}</td>
              <td className="max-w-[220px] truncate" title={p.observacoes}>{p.observacoes || "—"}</td>
              <td className="whitespace-nowrap"><Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Imprimir planejamento ${p.numero ?? ""}`.trim()} title="Imprimir planejamento" onClick={() => print([p])}><Printer className="h-4 w-4" /></Button></td>
            </tr>
            {isOpen && <tr><td colSpan={12} className="!p-0"><PlanDetail plano={p} outros={planos.filter((o) => o.id !== p.id)} name={name} canWrite={canWrite} /></td></tr>}
          </Fragment>; })}
          {!planos.length && <tr><td colSpan={12} className="text-center text-muted-foreground py-8">{isPending ? "Carregando…" : "Nenhum planejamento ativo. Selecione notas em Depósito, Agendamentos ou Rancheiro e clique em Planejar."}</td></tr>}
        </tbody>
      </table>
    </div>
    {novo && <PlanejarDialog ids={[]} onClose={() => setNovo(false)} />}
  </div>;
}

function SortableCity({ id, disabled, children }: { id: string; disabled: boolean; children: (handle: React.ReactNode) => React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  return <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`border rounded-md bg-card ${isDragging ? "relative z-10 shadow-md" : ""}`}>
    {children(disabled ? null : <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0 touch-none cursor-grab active:cursor-grabbing" title="Arrastar para mudar a sequência" aria-label={`Arrastar cidade ${id}`} {...attributes} {...listeners}><GripVertical className="h-4 w-4" /></Button>)}
  </div>;
}

function PlanDetail({ plano, outros, name, canWrite }: { plano: Planejamento; outros: Planejamento[]; name: (n: PlanNote) => string; canWrite: boolean }) {
  const qc = useQueryClient();
  const supplierName = useSupplierNames();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [destino, setDestino] = useState("");
  const [juntar, setJuntar] = useState("");
  const [split, setSplit] = useState<{ ids: string[]; destino: string | null; romaneios: string[] } | null>(null);
  const [enviar, setEnviar] = useState(false);
  const [busy, setBusy] = useState(false);
  const tree = useMemo(() => planTree(plano.notas, plano.sequencia, name), [plano]);
  const order = tree.map((c) => c.key);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const refresh = () => qc.invalidateQueries();
  const run = async (fn: () => Promise<unknown>, okMsg: string) => { setBusy(true); try { const r = await fn(); if (r !== null) toast.success(okMsg); setSel(new Set()); refresh(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); } };
  const pick = (ids: string[], on: boolean) => { const s = new Set(sel); ids.forEach((i) => (on ? s.add(i) : s.delete(i))); setSel(s); };
  const allOf = (ids: string[]) => ids.length > 0 && ids.every((i) => sel.has(i));

  async function saveMeta(patch: Record<string, unknown>) {
    const r = await supabase.from("planejamentos").update(patch as any).eq("id", plano.id);
    if (r.error) toast.error(r.error.code === "23505" ? "Já existe um planejamento ativo com esse número" : r.error.message); else refresh();
  }
  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const next = arrayMove(order, order.indexOf(String(e.active.id)), order.indexOf(String(e.over.id)));
    qc.setQueryData<Planejamento[]>(["planejamentos"], (old) => old?.map((p) => (p.id === plano.id ? { ...p, sequencia: next } : p)));
    saveMeta({ sequencia: next });
  }
  const mover = (ids: string[], dest: string | null, fracionar: boolean) => run(async () => {
    if (dest) return planejarNotas(dest, null, ids, fracionar);
    const r = await supabase.rpc("planejamento_remover_notas", { _notas: ids }); if (r.error) throw new Error(r.error.message); return r.data;
  }, dest ? `${ids.length} nota(s) movida(s) para o planejamento ${outros.find((o) => o.id === dest)?.numero}` : `${ids.length} nota(s) devolvida(s) à área de origem`);
  function pedirMovimento(dest: string | null) {
    const ids = [...sel]; const roms = splitRomaneios(plano.notas, ids);
    if (roms.length) setSplit({ ids, destino: dest, romaneios: roms.map((r) => plano.notas.find((n) => n.romaneio_id === r)?.romaneio?.numero ?? "") });
    else mover(ids, dest, false);
  }

  return <div className="p-3 bg-muted/40 space-y-3">
    <div className="grid sm:grid-cols-[120px_1fr_2fr] gap-2">
      <div><Label className="text-[11px]">Número</Label><Input className="h-8" disabled={!canWrite} defaultValue={plano.numero} key={`n${plano.numero}`} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== plano.numero && saveMeta({ numero: e.target.value.trim() })} /></div>
      <div><Label className="text-[11px]">Identificação ou destino</Label><Input className="h-8" disabled={!canWrite} defaultValue={plano.identificacao} key={`i${plano.identificacao}`} onBlur={(e) => e.target.value !== plano.identificacao && saveMeta({ identificacao: e.target.value.trim() })} /></div>
      <div><Label className="text-[11px]">Observações</Label><Input className="h-8" disabled={!canWrite} defaultValue={plano.observacoes} key={`o${plano.observacoes}`} onBlur={(e) => e.target.value !== plano.observacoes && saveMeta({ observacoes: e.target.value.trim() })} /></div>
    </div>
    {canWrite && <div className="flex flex-wrap items-center gap-2 text-sm">
      <Button size="sm" className="h-8" disabled={busy || !plano.notas.length} onClick={() => setEnviar(true)}><Send className="h-3.5 w-3.5 mr-1" />Enviar para Separação</Button>
      <select aria-label="Juntar com outro planejamento" className="h-8 rounded-md border bg-background px-2 text-xs" value={juntar} onChange={(e) => setJuntar(e.target.value)}>
        <option value="">Juntar com…</option>{outros.map((o) => <option key={o.id} value={o.id}>Planejamento {o.numero}{o.identificacao ? ` — ${o.identificacao}` : ""}</option>)}</select>
      <Button size="sm" variant="outline" className="h-8" disabled={busy || !juntar} onClick={() => { const d = outros.find((o) => o.id === juntar); if (d && window.confirm(`Juntar o planejamento ${plano.numero} ao planejamento ${d.numero}? As notas passam para o ${d.numero}.`)) run(async () => { const r = await supabase.rpc("planejamento_juntar", { _origem: plano.id, _destino: d.id }); if (r.error) throw new Error(r.error.message); return r.data; }, `Planejamentos juntados no ${d.numero}`); }}><Merge className="h-3.5 w-3.5 mr-1" />Juntar</Button>
      <Button size="sm" variant="ghost" className="h-8 text-destructive-ink" disabled={busy} onClick={() => { if (window.confirm(`Excluir o planejamento ${plano.numero}? As ${plano.notas.length} nota(s) voltam a ficar livres; nenhuma nota fiscal é apagada.`)) run(async () => { const r = await supabase.rpc("planejamento_excluir", { _id: plano.id }); if (r.error) throw new Error(r.error.message); return r.data; }, `Planejamento ${plano.numero} excluído`); }}><Trash2 className="h-3.5 w-3.5 mr-1" />Excluir planejamento</Button>
    </div>}
    {canWrite && sel.size > 0 && <div className="flex flex-wrap items-center gap-2 rounded-md border bg-accent/40 px-2 py-1.5 text-sm">
      <b>{sel.size} nota(s) selecionada(s)</b>
      <select aria-label="Planejamento de destino" className="h-8 rounded-md border bg-background px-2 text-xs" value={destino} onChange={(e) => setDestino(e.target.value)}>
        <option value="">Escolha o planejamento de destino…</option>{outros.map((o) => <option key={o.id} value={o.id}>Planejamento {o.numero}{o.identificacao ? ` — ${o.identificacao}` : ""}</option>)}</select>
      <Button size="sm" className="h-8" disabled={busy || !destino} onClick={() => pedirMovimento(destino)}>Mover para outro planejamento</Button>
      <Button size="sm" variant="outline" className="h-8" disabled={busy} onClick={() => pedirMovimento(null)}>Retirar do planejamento</Button>
      <Button size="sm" variant="ghost" className="h-8" onClick={() => setSel(new Set())}>Limpar</Button>
    </div>}
    <PedidosAnexados planejamentoId={plano.id} canWrite={canWrite} />
    <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={onDragEnd}>
      <SortableContext items={order} strategy={verticalListSortingStrategy}>
        <div className="space-y-2">{tree.map((c, i) => { const cityIds = c.clientes.flatMap((cl) => cl.notas.map((n) => n.id)); return <SortableCity key={c.key} id={c.key} disabled={!canWrite}>{(handle) => <>
          <div className="flex flex-wrap items-center gap-2 px-2 py-1 border-b bg-muted/60 text-sm">
            {handle}<span className="font-mono text-xs text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
            {canWrite && <Checkbox aria-label={`Selecionar cidade ${c.key}`} checked={allOf(cityIds)} onCheckedChange={(v) => pick(cityIds, v === true)} />}
            <b>{c.key}</b><span className="text-xs text-muted-foreground">{c.notas} NF(s) · {fmtKg(c.peso)} · {fmtNum(c.volumes)} vol.</span>
          </div>
          <table className="table-erp"><tbody>{c.clientes.map((cl) => { const ids = cl.notas.map((n) => n.id); return <tr key={cl.key}>
            <td className="w-8">{canWrite && <Checkbox aria-label={`Selecionar cliente ${cl.nome}`} checked={allOf(ids)} onCheckedChange={(v) => pick(ids, v === true)} />}</td>
            <td className="w-[26%] font-medium">{cl.nome}{cl.romaneios.length > 0 && <span className="ml-1 rounded border px-1 text-[10px] font-semibold">Romaneio {cl.romaneios.join(", ")}</span>}</td>
            <td className="w-[18%] text-muted-foreground">{[...new Set(cl.notas.map(n => supplierName(n.fornecedor, n.cnpj_emissor)).filter(Boolean))].join(", ") || "—"}</td>
            <td><span className="inline-flex flex-wrap gap-x-2 gap-y-0.5 font-mono">{cl.notas.map((n) => <label key={n.id} className="inline-flex items-center gap-1">
              {canWrite && <input type="checkbox" aria-label={`Selecionar NF ${n.numero}`} checked={sel.has(n.id)} onChange={(e) => pick([n.id], e.target.checked)} />}<NotaLink id={n.id} numero={n.numero} /></label>)}</span></td>
            <td className="w-28 text-right">{fmtKg(cl.peso)}</td><td className="w-20 text-right">{fmtNum(cl.volumes)}</td>
          </tr>; })}</tbody></table>
        </>}</SortableCity>; })}
          {!tree.length && <p className="text-sm text-muted-foreground">Planejamento sem notas.</p>}
        </div>
      </SortableContext>
    </DndContext>
    {split && <Dialog open onOpenChange={(o) => !o && setSplit(null)}><DialogContent className="max-w-md">
      <DialogHeader><DialogTitle>Romaneio do Rancheiro na seleção</DialogTitle>
        <DialogDescription>A seleção contém apenas parte do romaneio {split.romaneios.join(", ")}. Um romaneio não é dividido sem a sua confirmação.</DialogDescription></DialogHeader>
      <DialogFooter className="gap-2 sm:flex-col sm:items-stretch">
        <Button onClick={() => { const ids = withWholeRomaneios(plano.notas, split.ids); setSplit(null); mover(ids, split.destino, false); }}>Mover o romaneio inteiro</Button>
        <Button variant="outline" onClick={() => { const s = split; setSplit(null); mover(s.ids, s.destino, true); }}>Fracionar o romaneio (mover só a seleção)</Button>
        <Button variant="ghost" onClick={() => setSplit(null)}>Cancelar</Button>
      </DialogFooter>
    </DialogContent></Dialog>}
    {enviar && <EnviarSeparacaoDialog plano={plano} name={name} onClose={() => setEnviar(false)} />}
  </div>;
}

function EnviarSeparacaoDialog({ plano, name, onClose }: { plano: Planejamento; name: (n: PlanNote) => string; onClose: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [motorista, setMotorista] = useState(""); const [veiculo, setVeiculo] = useState(""); const [data, setData] = useState(""); const [obs, setObs] = useState("");
  const { data: motoristas = [] } = useQuery({ queryKey: ["motoristas-disp"], queryFn: async () => (await supabase.from("motoristas").select("id,nome").eq("situacao", "disponivel")).data ?? [] });
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos-disp"], queryFn: async () => (await supabase.from("veiculos").select("id,placa,modelo").eq("situacao", "disponivel")).data ?? [] });
  const t = planTotals(plano.notas);
  const mut = useMutation({
    mutationFn: async () => {
      const r = await supabase.rpc("planejamento_enviar_separacao", { _id: plano.id, _motorista: (motorista || null) as any, _veiculo: (veiculo || null) as any, _data: (data || null) as any, _obs: obs, _layout: planLayout(plano.notas, plano.sequencia, name) as any });
      if (r.error) throw new Error(r.error.message);
      return r.data as { carga_id: string; numero: number; notas: number };
    },
    onSuccess: (c) => { toast.success(`Carga #${c.numero} criada em separação com ${c.notas} nota(s)`); qc.invalidateQueries(); onClose(); navigate({ to: "/cargas/$id", params: { id: c.carga_id } }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const sel = "h-9 w-full rounded-md border bg-background px-2 text-sm";
  return <Dialog open onOpenChange={(o) => !o && !mut.isPending && onClose()}><DialogContent className="max-w-lg">
    <DialogHeader><DialogTitle>Enviar planejamento {plano.numero} para Separação</DialogTitle>
      <DialogDescription>Cria uma única carga oficial com {t.notas} nota(s), {fmtKg(t.peso)} e {fmtNum(t.volumes)} volume(s), mantendo a sequência das cidades. A partir daqui valem as regras oficiais da carga; ela só vai ao motorista em “Colocar em Rota”.</DialogDescription></DialogHeader>
    <div className="grid sm:grid-cols-2 gap-3">
      <div><Label className="text-[11px]">Motorista (opcional)</Label><select className={sel} value={motorista} onChange={(e) => setMotorista(e.target.value)}><option value="">Definir depois</option>{motoristas.map((m: any) => <option key={m.id} value={m.id}>{m.nome}</option>)}</select></div>
      <div><Label className="text-[11px]">Veículo (opcional)</Label><select className={sel} value={veiculo} onChange={(e) => setVeiculo(e.target.value)}><option value="">Definir depois</option>{veiculos.map((v: any) => <option key={v.id} value={v.id}>{v.placa} • {v.modelo}</option>)}</select></div>
      <div><Label className="text-[11px]">Data prevista (opcional)</Label><Input type="date" value={data} onChange={(e) => setData(e.target.value)} /></div>
      <div><Label className="text-[11px]">Observações (opcional)</Label><Input value={obs} onChange={(e) => setObs(e.target.value)} /></div>
    </div>
    <DialogFooter><Button variant="outline" disabled={mut.isPending} onClick={onClose}>Cancelar</Button><Button disabled={mut.isPending} onClick={() => mut.mutate()}>{mut.isPending ? "Criando carga…" : "Confirmar e criar carga"}</Button></DialogFooter>
  </DialogContent></Dialog>;
}
