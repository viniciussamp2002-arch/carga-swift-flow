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
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { fmtKg } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Ban, Undo2, MoreHorizontal, ChevronDown, ChevronRight, CheckCircle2, AlertTriangle } from "lucide-react";
import { LiveDot } from "@/components/LiveDot";
import { RecusaDialog } from "@/components/Refusal";
import { RetornoNotaDialog } from "@/components/OutboundLoadActions";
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
  const [dlg, setDlg] = useState<{ tipo: "recusa" | "retorno"; nota: any } | null>(null);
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
      <PageHeader title="Entregas em Rota" subtitle={`${grupos.length} carga(s) em rota • ${notas.length} nota(s) aguardando entrega`}
        actions={canWrite ? <Link to="/baixa-canhotos"><Button size="sm" className="h-9"><CheckCircle2 className="h-4 w-4 mr-1" />Baixa rápida de canhotos</Button></Link> : undefined} />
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
                  <td className="font-mono font-semibold" onClick={(e) => e.stopPropagation()}><span className="inline-flex items-center gap-1.5"><LiveDot label="Carga em rota agora" /><CargaLink id={g.id} numero={g.numero} /></span></td>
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
                                  <DropdownMenuItem onSelect={() => setDlg({ tipo: "retorno", nota: n })}><Undo2 className="h-4 w-4" />Retorno (voltou sem entregar)</DropdownMenuItem>
                                  <DropdownMenuItem className="text-destructive-ink" onSelect={() => setDlg({ tipo: "recusa", nota: n })}><Ban className="h-4 w-4" />Cliente recusou</DropdownMenuItem>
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
      {dlg?.tipo === "recusa" && <RecusaDialog nota={dlg.nota} cargaNumero={dlg.nota.cargas?.numero} onClose={() => setDlg(null)} />}
      {dlg?.tipo === "retorno" && <RetornoNotaDialog carga={{ id: dlg.nota.carga_id, ...dlg.nota.cargas }} nota={dlg.nota} onClose={() => setDlg(null)} />}
      {baixa && user && <BaixaDiretaDialog nota={baixa} open userId={user.id} onClose={() => setBaixa(null)} />}
      {ocorrencia && <RegistrarOcorrencia nota={ocorrencia} etapa="tentativa_entrega" onClose={() => setOcorrencia(null)} />}
    </div>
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
            <td className="text-right">{ns.length}</td><td className="text-right">{fmtNum(t.p, 2)}</td><td className="text-right">{fmtNum(t.v)}</td><td className="text-right">{fmtBRL(t.r)}</td>
            <td className="max-w-[260px] truncate" title={[...new Set(ns.map((n: any) => `${n.cliente} (${n.cidade})`))].join("; ")}>{[...new Set(ns.map((n: any) => n.cidade))].join(", ")}</td>
            <td><Link to="/cargas/$id" params={{ id: c.id }} className="text-primary underline text-xs">Abrir / iniciar rota</Link></td></tr>; })}</tbody></table></div>
    </div>
  );
}
