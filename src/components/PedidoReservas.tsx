import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { X, Receipt } from "lucide-react";
import { fmtBRL, fmtKg, fmtNum } from "@/lib/format";
import { usePedidoClientNames, useSchedulingClients } from "@/hooks/useClientAliases";
import { planejarNotas, usePlanejamentos } from "@/components/Planning";
import { RomaneioPrepDialog } from "@/components/Romaneios";
import { nextPlanNumber, planTotals } from "@/lib/planning";
import { agendaNameOptions, pedidoPendente, pedidoSituacao, pedidoTotals, schedulingClientOf, suggestAgendaName, type PedidoReservado } from "@/lib/pedido-reservas";

const SELECT = "*, planejamento:planejamento_id(numero), carga:carga_id(numero,status,situacao), pedido_notas(nota_id, notas_fiscais(id, numero, recebida))";

/** Pedidos still standing in for their notes in Agendamentos, a plan or an open load. */
export function usePedidosReservados(enabled = true) {
  return useQuery({
    queryKey: ["pedidos-reservados"], enabled,
    queryFn: async (): Promise<PedidoReservado[]> => {
      const r = await supabase.from("pedidos_fornecedor").select(SELECT)
        .or("agenda_data.not.is.null,planejamento_id.not.is.null,carga_id.not.is.null").neq("status", "cancelado").order("numero_pedido");
      // Roles without access to pedidos simply see none.
      if (r.error) return [];
      return ((r.data ?? []) as unknown as PedidoReservado[]).filter(pedidoPendente);
    },
  });
}

async function patchPedidos(ids: string[], patch: Record<string, unknown>) {
  const r = await supabase.from("pedidos_fornecedor").update(patch as never).in("id", ids).select("id");
  if (r.error) throw new Error(r.error.message);
  if ((r.data ?? []).length < ids.length) throw new Error("Nem todos os pedidos puderam ser alterados. Atualize a tela e tente de novo.");
}

/** Sends pedidos of scheduling clients to Agendamentos: client name (registered ones suggested) + date; status is already "Agendado". */
export function AgendarPedidosDialog({ pedidos, onClose }: { pedidos: PedidoReservado[]; onClose: (done: boolean) => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const clients = useSchedulingClients();
  const clientName = usePedidoClientNames();
  const ok = pedidos.filter((p) => schedulingClientOf(p.cnpj, clients));
  const fora = pedidos.filter((p) => !schedulingClientOf(p.cnpj, clients));
  const [nome, setNome] = useState("");
  const [touched, setTouched] = useState(false);
  const [data, setData] = useState("");
  const [obs, setObs] = useState("");
  const sugerido = suggestAgendaName(ok, clients);
  useEffect(() => { if (!touched) setNome(sugerido); }, [sugerido, touched]);
  const mut = useMutation({
    mutationFn: () => patchPedidos(ok.map((p) => p.id), { agenda_cliente: nome.trim(), agenda_data: data, agenda_obs: obs.trim() }),
    onSuccess: () => {
      toast.success(`${ok.length} pedido(s) enviado(s) para Agendamentos como Agendado`, { action: { label: "Ver agendamentos", onClick: () => navigate({ to: "/agendamentos" }) } });
      qc.invalidateQueries(); onClose(true);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return <Dialog open onOpenChange={(o) => !o && onClose(false)}><DialogContent className="max-w-lg max-h-[90vh] overflow-auto">
    <DialogHeader><DialogTitle>Enviar para Agendamentos ({ok.length} pedido(s))</DialogTitle>
      <DialogDescription>O pedido aparece em Agendamentos com cor de pedido e status Agendado. Ao faturar, a nota assume o lugar dele com a mesma data.</DialogDescription></DialogHeader>
    <div className="max-h-32 overflow-auto rounded-md border p-2 text-xs">
      {ok.map((p) => <div key={p.id} className="pedido-row">Pedido <b>{p.numero_pedido}</b> — {clientName(p.cliente, p.cnpj)} · {p.cidade || "—"} · {fmtKg(Number(p.peso ?? 0))}</div>)}
      {!ok.length && <div className="text-muted-foreground">Nenhum pedido selecionado é de cliente de agendamento.</div>}
    </div>
    {fora.length > 0 && <p role="status" className="rounded-md border border-warning/40 bg-warning/10 p-2 text-xs">
      {fora.length} pedido(s) ficam de fora porque o CNPJ não é de cliente cadastrado como agendamento: {fora.map((p) => p.numero_pedido).join(", ")}.</p>}
    <div className="grid sm:grid-cols-2 gap-3">
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="ag-nome" className="text-[11px]">Cliente (nome no agendamento)</Label>
        <Input id="ag-nome" list="ag-nomes" value={nome} onChange={(e) => { setTouched(true); setNome(e.target.value); }} placeholder="Escolha um cliente de agendamento" />
        <datalist id="ag-nomes">{agendaNameOptions(clients).map((n) => <option key={n} value={n} />)}</datalist></div>
      <div className="space-y-1"><Label htmlFor="ag-data" className="text-[11px]">Data de agendamento</Label><Input id="ag-data" type="date" value={data} onChange={(e) => setData(e.target.value)} /></div>
      <div className="space-y-1"><Label className="text-[11px]">Status</Label><div><span className="inline-block rounded border px-2 py-1 text-xs font-semibold stage-agendado">Agendado</span></div></div>
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="ag-obs" className="text-[11px]">Observação (opcional)</Label><Input id="ag-obs" value={obs} onChange={(e) => setObs(e.target.value)} /></div>
    </div>
    <DialogFooter><Button variant="outline" onClick={() => onClose(false)}>Cancelar</Button>
      <Button disabled={mut.isPending || !ok.length || !nome.trim() || !data} onClick={() => mut.mutate()}>Enviar para Agendamentos</Button></DialogFooter>
  </DialogContent></Dialog>;
}

/** Attaches pedidos to a plan or to a load being assembled (pré-romaneio). A pedido stays in one of them, never both. */
export function AnexarPedidosDialog({ pedidos, modo, onClose }: { pedidos: PedidoReservado[]; modo: "planejamento" | "carga"; onClose: (done: boolean) => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const plan = modo === "planejamento";
  const { data: planos = [], isSuccess } = usePlanejamentos(plan);
  const { data: cargas = [] } = useQuery({
    queryKey: ["cargas-abertas"], enabled: !plan,
    queryFn: async () => (await supabase.from("cargas").select("id,numero,status,notas_fiscais(count)").eq("situacao", "ativa").in("status", ["separacao", "carregamento"]).order("numero")).data ?? [],
  });
  const [novo, setNovo] = useState(true);
  const [destino, setDestino] = useState("");
  const [numero, setNumero] = useState("");
  const [ident, setIdent] = useState("");
  useEffect(() => { if (plan && isSuccess && !numero) setNumero(nextPlanNumber(planos.map((p) => p.numero))); }, [isSuccess]);
  const t = pedidoTotals(pedidos);
  const mut = useMutation({
    mutationFn: async () => {
      const ids = pedidos.map((p) => p.id);
      if (plan) {
        const id = novo ? await planejarNotas(null, { numero, identificacao: ident, observacoes: "" }, []) : destino;
        if (!id) throw new Error("Planejamento não criado");
        await patchPedidos(ids, { planejamento_id: id, carga_id: null });
        return { id, label: `planejamento ${novo ? numero : planos.find((p) => p.id === id)?.numero ?? ""}` };
      }
      let carga = cargas.find((c: any) => c.id === destino) as any;
      if (novo) { const r = await supabase.from("cargas").insert({ status: "separacao" }).select("id,numero").single(); if (r.error) throw new Error(r.error.message); carga = r.data; }
      await patchPedidos(ids, { carga_id: carga.id, planejamento_id: null });
      await supabase.from("historico").insert({ entidade: "carga", entidade_id: carga.id, acao: "criada", descricao: `${ids.length} pedido(s) do Rancheiro anexado(s) à carga #${carga.numero}: ${pedidos.map((p) => p.numero_pedido).join(", ")}` });
      return { id: carga.id as string, label: `carga #${carga.numero}` };
    },
    onSuccess: (r) => {
      toast.success(`${pedidos.length} pedido(s) anexado(s) ${plan ? "ao" : "à"} ${r.label}`, { action: { label: "Abrir", onClick: () => plan ? navigate({ to: "/cargas", search: { aba: "planejamentos", p: r.id } }) : navigate({ to: "/cargas/$id", params: { id: r.id } }) } });
      qc.invalidateQueries(); onClose(true);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const vazio = plan ? !planos.length : !cargas.length;
  return <Dialog open onOpenChange={(o) => !o && onClose(false)}><DialogContent className="max-w-xl max-h-[90vh] overflow-auto">
    <DialogHeader><DialogTitle>{plan ? "Anexar pedidos ao planejamento" : "Anexar pedidos à carga"} ({pedidos.length})</DialogTitle>
      <DialogDescription>{t.n} pedido(s) · {fmtKg(t.peso)} · {fmtNum(t.m3, 3)} m³. Funciona como um pré-romaneio: ao faturar, a nota entra no lugar do pedido.</DialogDescription></DialogHeader>
    <div className="flex flex-wrap gap-1">
      <Button size="sm" variant={novo ? "default" : "outline"} onClick={() => setNovo(true)}>{plan ? "Criar novo planejamento" : "Nova carga"}</Button>
      <Button size="sm" variant={!novo ? "default" : "outline"} disabled={vazio} onClick={() => setNovo(false)}>{plan ? "Planejamento existente" : "Carga em montagem"}</Button>
    </div>
    {novo ? (plan ? <div className="grid sm:grid-cols-2 gap-3">
      <div className="space-y-1"><Label htmlFor="pl-num" className="text-[11px]">Número do planejamento</Label><Input id="pl-num" value={numero} onChange={(e) => setNumero(e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="pl-id" className="text-[11px]">Identificação ou destino (opcional)</Label><Input id="pl-id" value={ident} onChange={(e) => setIdent(e.target.value)} /></div>
    </div> : <p className="text-xs text-muted-foreground">Cria uma carga em separação, sem motorista e veículo (definidos depois na carga).</p>)
    : <div className="space-y-1.5 max-h-72 overflow-auto">
      {plan ? planos.map((p) => { const pt = planTotals(p.notas); return <label key={p.id} className={`flex gap-2 items-start rounded-md border p-2 text-sm cursor-pointer ${destino === p.id ? "border-primary bg-primary/5" : ""}`}>
        <input type="radio" name="dest" className="mt-1" checked={destino === p.id} onChange={() => setDestino(p.id)} />
        <span><b>Planejamento {p.numero}</b>{p.identificacao ? ` — ${p.identificacao}` : ""}<span className="block text-xs text-muted-foreground">{pt.notas} nota(s) · {fmtKg(pt.peso)}</span></span></label>; })
      : cargas.map((c: any) => <label key={c.id} className={`flex gap-2 items-start rounded-md border p-2 text-sm cursor-pointer ${destino === c.id ? "border-primary bg-primary/5" : ""}`}>
        <input type="radio" name="dest" className="mt-1" checked={destino === c.id} onChange={() => setDestino(c.id)} />
        <span><b>Carga #{String(c.numero).padStart(2, "0")}</b><span className="block text-xs text-muted-foreground">{c.status === "separacao" ? "em separação" : "em carregamento"} · {c.notas_fiscais?.[0]?.count ?? 0} nota(s)</span></span></label>)}
    </div>}
    <DialogFooter><Button variant="outline" onClick={() => onClose(false)}>Cancelar</Button>
      <Button disabled={mut.isPending || (novo ? plan && !numero.trim() : !destino)} onClick={() => mut.mutate()}>Anexar pedidos</Button></DialogFooter>
  </DialogContent></Dialog>;
}

/** Pedidos attached to a plan or load, shown in the pedido colour until they are billed (pré-romaneio). */
export function PedidosAnexados({ planejamentoId, cargaId, canWrite }: { planejamentoId?: string; cargaId?: string; canWrite: boolean }) {
  const qc = useQueryClient();
  const { data: todos = [] } = usePedidosReservados();
  const clientName = usePedidoClientNames();
  const [romaneio, setRomaneio] = useState(false);
  const pedidos = todos.filter((p) => (planejamentoId ? p.planejamento_id === planejamentoId : p.carga_id === cargaId));
  const retirar = useMutation({
    mutationFn: (p: PedidoReservado) => patchPedidos([p.id], planejamentoId ? { planejamento_id: null } : { carga_id: null }),
    onSuccess: () => { toast.success("Pedido retirado"); qc.invalidateQueries(); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!pedidos.length) return null;
  const t = pedidoTotals(pedidos);
  const aptos = pedidos.filter((p) => p.status !== "faturado" && !p.romaneio_id);
  return <div className="bg-card border rounded-md overflow-hidden mb-4">
    <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b text-sm">
      <span className="font-semibold">Pedidos anexados (pré-romaneio)</span><span className="pedido-tag">Pedido, ainda sem nota</span>
      <span className="text-xs text-muted-foreground">{t.n} pedido(s) · {fmtKg(t.peso)} · {fmtNum(t.m3, 3)} m³ · {fmtBRL(t.valor)}</span>
      {canWrite && <Button size="sm" variant="outline" className="ml-auto h-7 text-xs" disabled={!aptos.length} title={aptos.length ? "Montar o romaneio destes pedidos para faturar" : "Estes pedidos já estão em romaneio"} onClick={() => setRomaneio(true)}><Receipt className="h-3.5 w-3.5 mr-1" />Gerar romaneio{aptos.length ? ` (${aptos.length})` : ""}</Button>}
    </div>
    <table className="table-erp"><thead><tr><th>Pedido</th><th>Cliente</th><th>Cidade</th><th>Rota</th><th className="text-right">Peso</th><th className="text-right">M³</th><th className="text-right">Valor</th><th>Situação</th><th /></tr></thead>
      <tbody>{pedidos.map((p) => <tr key={p.id} className="pedido-row">
        <td className="font-mono font-semibold">{p.numero_pedido}</td><td>{clientName(p.cliente, p.cnpj)}</td><td>{p.cidade || "—"}</td><td>{p.rota || "—"}</td>
        <td className="text-right">{fmtKg(Number(p.peso ?? 0))}</td><td className="text-right">{fmtNum(Number(p.m3 ?? 0), 3)}</td><td className="text-right">{fmtBRL(Number(p.valor ?? 0))}</td><td>{pedidoSituacao(p)}</td>
        <td>{canWrite && <Button size="sm" variant="ghost" className="h-7 text-xs" aria-label={`Retirar pedido ${p.numero_pedido}`} disabled={retirar.isPending} onClick={() => retirar.mutate(p)}><X className="h-3.5 w-3.5 mr-1" />Retirar</Button>}</td>
      </tr>)}</tbody></table>
    {romaneio && <RomaneioPrepDialog romaneio={null} pedidos={aptos} onClose={() => { setRomaneio(false); qc.invalidateQueries(); }} />}
  </div>;
}

export { patchPedidos };
