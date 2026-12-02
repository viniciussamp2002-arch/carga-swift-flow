import { pageHead } from "@/lib/page-head";
import { CargaLink } from "@/components/Consulta";
import { useClientAliases } from "@/hooks/useClientAliases";
import { OcorrenciaBadge, RegistrarOcorrencia } from "@/components/Ocorrencias";
import { BaixaDiretaDialog } from "@/components/BaixaDiretaDialog";
import { canOfficeDeliverNote } from "@/lib/load-lifecycle";
import { groupNotasByCarga } from "@/lib/default-order";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Fragment, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { NOTA_STATUS_LABEL, fmtKg } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { X, RotateCcw, MoreHorizontal, ChevronDown, ChevronRight, CheckCircle2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { z } from "zod";
import { ComprovantesPendentes } from "@/components/ComprovantesPendentes";
import { fmtDate, fmtNum, fmtBRL } from "@/lib/format";

const searchSchema = z.object({ carga: z.string().optional() }).optional();
export const Route = createFileRoute("/_authenticated/entregas")({
  head: () => pageHead("Entregas", "Acompanhamento das entregas em rota."),
  component: EntregasPage,
  validateSearch: searchSchema,
});

function EntregasPage() {
  const aliasName = useClientAliases();
  const { canWrite, user } = useAuth();
  const search = Route.useSearch();
  const [abertas, setAbertas] = useState<Set<string>>(new Set(search?.carga ? [search.carga] : []));
  const [dlg, setDlg] = useState<{ open: boolean; tipo: "entregue" | "nao_entregue" | "devolvida"; nota: any | null }>({ open: false, tipo: "entregue", nota: null });
  const [baixa, setBaixa] = useState<any | null>(null);
  const [ocorrencia, setOcorrencia] = useState<any | null>(null);

  const { data: notas = [] } = useQuery({
    queryKey: ["entregas-notas"],
    queryFn: async () => (await supabase.from("notas_fiscais")
      .select("*, cargas:carga_id!inner(numero, situacao, status, data_saida, motoristas:motorista_id(nome), veiculos:veiculo_id(placa))")
      .eq("cargas.situacao", "ativa").eq("status", "em_rota").order("cidade")).data ?? [],
  });
  const grupos = groupNotasByCarga(notas);
  const toggle = (id: string) => setAbertas((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  return (
    <div>
      <CargasEmMontagem />
      <PageHeader title="Entregas em Rota" subtitle={`${grupos.length} carga(s) em rota • ${notas.length} nota(s) aguardando entrega`} />
      <div className="bg-card border rounded-md overflow-x-auto">
        <table className="table-erp">
          <thead>
            <tr>
              <th className="w-8" /><th>Carga</th><th>Motorista</th><th>Placa</th><th>Destinos</th>
              <th className="text-right">Notas</th><th className="text-right">Peso</th>
            </tr>
          </thead>
          <tbody>
            {grupos.map((g) => {
              const aberta = abertas.has(g.id);
              const c = g.notas[0]?.cargas;
              return <Fragment key={g.id}>
                <tr className="cursor-pointer" aria-expanded={aberta} title={aberta ? "Clique para recolher" : "Clique para ver as notas da carga"} onClick={() => toggle(g.id)}>
                  <td>{aberta ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</td>
                  <td className="font-mono font-semibold" onClick={(e) => e.stopPropagation()}><CargaLink id={g.id} numero={g.numero} /></td>
                  <td>{c?.motoristas?.nome ?? "—"}</td>
                  <td className="font-mono">{c?.veiculos?.placa ?? "—"}</td>
                  <td className="max-w-[320px] truncate" title={g.cidades.join(", ")}>{g.cidades.join(", ")}</td>
                  <td className="text-right">{g.notas.length}</td>
                  <td className="text-right">{fmtKg(g.peso)}</td>
                </tr>
                {aberta && <tr className="hover:!bg-transparent"><td colSpan={7} className="!p-0">
                  <div className="border-l-4 border-primary/40 bg-muted/30 px-3 py-2">
                    <table className="table-erp">
                      <thead><tr><th>NF</th><th>Cliente</th><th>Cidade</th><th className="text-right">Peso</th><th className="w-12 text-right">Ações</th></tr></thead>
                      <tbody>
                        {g.notas.map((n: any) => (
                          <tr key={n.id}>
                            <td className="font-mono"><OcorrenciaBadge nota={n} variant="number" /></td>
                            <td title={n.cliente}>{aliasName(n.cliente, n.cnpj_destinatario)}</td>
                            <td>{n.cidade}/{n.uf}</td>
                            <td className="text-right">{fmtKg(n.peso)}</td>
                            <td className="text-right">
                              {canWrite && <DropdownMenu>
                                <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Ações da NF ${n.numero}`} title="Ações"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  <DropdownMenuItem disabled={!canOfficeDeliverNote(n)} onSelect={() => setBaixa(n)}><CheckCircle2 className="h-4 w-4" />Dar baixa de entrega</DropdownMenuItem>
                                  <DropdownMenuItem onSelect={() => setOcorrencia(n)}><AlertTriangle className="h-4 w-4" />Registrar ocorrência</DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem onSelect={() => setDlg({ open: true, tipo: "nao_entregue", nota: n })}><X className="h-4 w-4" />Não entregue</DropdownMenuItem>
                                  <DropdownMenuItem className="text-destructive" onSelect={() => setDlg({ open: true, tipo: "devolvida", nota: n })}><RotateCcw className="h-4 w-4" />Devolver</DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </td></tr>}
              </Fragment>;
            })}
            {grupos.length === 0 && <tr><td colSpan={7} className="text-center py-8 text-muted-foreground">Nenhuma carga em rota</td></tr>}
          </tbody>
        </table>
      </div>
      {canWrite && <ComprovantesPendentes />}
      <EntregaDialog state={dlg} onClose={() => setDlg({ ...dlg, open: false })} />
      {baixa && user && <BaixaDiretaDialog nota={baixa} open userId={user.id} onClose={() => setBaixa(null)} />}
      {ocorrencia && <RegistrarOcorrencia nota={ocorrencia} etapa="tentativa_entrega" onClose={() => setOcorrencia(null)} />}
    </div>
  );
}

function EntregaDialog({ state, onClose }: any) {
  const qc = useQueryClient();
  const { open, tipo, nota } = state;
  const [data, setData] = useState(new Date().toISOString().slice(0, 16));
  const [motivo, setMotivo] = useState("");
  const [obs, setObs] = useState("");

  const mut = useMutation({
    mutationFn: async () => {
      if (!nota) return;
      // novo status da nota
      const novoStatus = tipo === "entregue" ? "entregue"
        : tipo === "nao_entregue" ? "disponivel"
        : "devolvida";
      const novoCarga = tipo === "nao_entregue" ? null : nota.carga_id;
      const { error } = await supabase.from("notas_fiscais").update({
        status: novoStatus, carga_id: novoCarga,
      }).eq("id", nota.id);
      if (error) throw error;
      await supabase.from("entregas").insert({
        nota_id: nota.id, carga_id: nota.carga_id,
        data_evento: new Date(data).toISOString(),
        resultado: tipo, motivo: motivo || null, observacao: obs || null,
      });
      await supabase.from("historico").insert({
        entidade: "nota", entidade_id: nota.id, acao: tipo,
        descricao: `NF ${nota.numero} marcada como ${NOTA_STATUS_LABEL[novoStatus]}${motivo ? ` — ${motivo}` : ""}`,
      });
    },
    onSuccess: () => { toast.success("Registrado"); qc.invalidateQueries(); onClose(); setMotivo(""); setObs(""); },
    onError: (e: any) => toast.error(e.message),
  });

  const titles: Record<string, string> = { entregue: "Marcar como entregue", nao_entregue: "Marcar como não entregue", devolvida: "Marcar como devolvida" };
  const motivos = ["Cliente ausente", "Endereço incorreto", "Recusa", "Sem agendamento", "Outros"];

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader><DialogTitle>{titles[tipo]} {nota && `— NF ${nota.numero}`}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label className="text-xs">Data / Hora</Label>
            <Input type="datetime-local" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
          {(tipo === "nao_entregue" || tipo === "devolvida") && (
            <div className="space-y-1">
              <Label className="text-xs">Motivo</Label>
              <Select value={motivo} onValueChange={setMotivo}>
                <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                <SelectContent>{motivos.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1">
            <Label className="text-xs">Observação</Label>
            <Textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={2} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => mut.mutate()} disabled={mut.isPending}>Confirmar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CargasEmMontagem() {
  const { data = [] } = useQuery({
    queryKey: ["cargas-montagem"],
    queryFn: async () => (await supabase.from("cargas").select("id,numero,status,data_prevista_saida,motoristas:motorista_id(nome),veiculos:veiculo_id(placa),notas_fiscais(id,peso,volumes,valor,cliente,cidade)").eq("situacao", "ativa").in("status", ["separacao", "carregamento"]).order("numero", { ascending: false })).data ?? [],
  });
  if (!data.length) return null;
  return (
    <div className="mb-4 rounded-md border bg-card p-3">
      <div className="mb-2 text-sm font-semibold">Cargas em montagem (ainda não saíram) — {data.length}</div>
      <div className="overflow-auto"><table className="table-erp"><thead><tr><th>Carga</th><th>Motorista</th><th>Placa</th><th>Data</th><th className="text-right">NFs</th><th className="text-right">Peso</th><th className="text-right">Volumes</th><th className="text-right">Valor</th><th>Destinos</th><th /></tr></thead>
        <tbody>{data.map((c: any) => { const ns = c.notas_fiscais ?? []; const t = ns.reduce((a: any, n: any) => ({ p: a.p + Number(n.peso ?? 0), v: a.v + Number(n.volumes ?? 0), r: a.r + Number(n.valor ?? 0) }), { p: 0, v: 0, r: 0 });
          return <tr key={c.id}><td className="font-semibold">#{c.numero}</td><td>{c.motoristas?.nome ?? "—"}</td><td>{c.veiculos?.placa ?? "—"}</td><td>{c.data_prevista_saida ? fmtDate(c.data_prevista_saida + "T12:00") : "—"}</td>
            <td className="text-right">{ns.length}</td><td className="text-right">{fmtNum(t.p, 3)}</td><td className="text-right">{fmtNum(t.v)}</td><td className="text-right">{fmtBRL(t.r)}</td>
            <td className="max-w-[260px] truncate" title={[...new Set(ns.map((n: any) => `${n.cliente} (${n.cidade})`))].join("; ")}>{[...new Set(ns.map((n: any) => n.cidade))].join(", ")}</td>
            <td><Link to="/cargas/$id" params={{ id: c.id }} className="text-primary underline text-xs">Abrir / iniciar rota</Link></td></tr>; })}</tbody></table></div>
    </div>
  );
}
