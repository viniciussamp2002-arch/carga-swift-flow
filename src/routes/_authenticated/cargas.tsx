import { pageHead } from "@/lib/page-head";
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { MoreHorizontal, Pencil, FolderOpen, ArrowRightCircle, X } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { CARGA_STATUS_LABEL, fmtDate, fmtKg, fmtNum } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { FilterTh } from "@/components/ColumnFilter";
import { applyColumnFilters, cascadeOptions, hasActiveFilters, sortRows, type ColFilters, type ColSort } from "@/lib/column-filters";
import { sortCargasFluxo } from "@/lib/default-order";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useState } from "react";
import { LoadActionDialog, LoadLifecycleItems, LoadStateFilter } from "@/components/LoadLifecycle";
import { LOAD_STATE_LABEL, canEditOutboundLoad, type LoadAction } from "@/lib/load-lifecycle";
import { EditarCargaDialog } from "@/components/OutboundLoadActions";
import { PlanningBoard } from "@/components/PlanningBoard";
import { usePlanejamentos } from "@/components/Planning";
import { LoadDeliveryProgress } from "@/components/LoadDeliveryProgress";
import { loadDeliveryProgress } from "@/lib/load-delivery-progress";
import { loadCities } from "@/lib/planning";
import { LiveDot } from "@/components/LiveDot";
import { LoadAssistant } from "@/components/LoadAssistant";

export const Route = createFileRoute("/_authenticated/cargas")({
  head: () => pageHead("Montagem de Cargas", "Organização de notas para expedição e entrega."), component: CargasPage,
  validateSearch: (s: Record<string, unknown>): { aba?: "planejamentos" | "montadas" | "assistente"; p?: string } => ({
    ...(s["aba"] === "planejamentos" || s["aba"] === "montadas" || s["aba"] === "assistente" ? { aba: s["aba"] } : {}),
    ...(typeof s["p"] === "string" && s["p"] ? { p: s["p"] } : {}),
  }) });

const STATUS_COLOR: Record<string, string> = {
  separacao: "bg-warning/15 text-warning-tint-foreground border-warning/40",
  carregamento: "bg-warning/25 text-warning-tint-foreground border-warning/50",
  em_rota: "bg-primary/15 text-primary border-primary/30",
  finalizada: "bg-success/15 text-success-ink border-success/30",
};

function CargasPage() {
  const nested = useRouterState({ select: state => state.location.pathname.startsWith("/cargas/") });
  const { canWrite } = useAuth();
  const qc = useQueryClient();
  const [stateF, setStateF] = useState("ativa");
  const [cf, setCf] = useState<ColFilters>({});
  const [sort, setSort] = useState<ColSort>(null);
  const [editing, setEditing] = useState<any | null>(null);
  const [lifecycle, setLifecycle] = useState<{ id: string; action: LoadAction } | null>(null);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: planos = [] } = usePlanejamentos(!nested);
  const { data: cargas = [] } = useQuery({
    queryKey: ["cargas"],
    queryFn: async () => {
      const { data } = await supabase
        .from("cargas")
        .select("*, motoristas:motorista_id(nome), veiculos:veiculo_id(placa), notas_fiscais(id, status, peso, volumes, cidade, uf), carga_retornos(id)")
        .order("numero", { ascending: false });
      return data ?? [];
    },
  });

  const updStatus = useMutation({
    mutationFn: async ({ id, status, numero }: any) => {
      const { error } = await supabase.from("cargas").update({ status }).eq("id", id);
      if (error) throw error;
      // Atualiza status das notas conforme novo status da carga
      const notaStatusMap: Record<string, string> = {
        separacao: "separacao", carregamento: "carregamento",
        em_rota: "em_rota", finalizada: "em_rota",
      };
      if (notaStatusMap[status]) {
        await supabase.from("notas_fiscais")
          .update({ status: notaStatusMap[status] as any })
          .eq("carga_id", id)
          .in("status", ["separacao", "carregamento", "em_rota"]);
      }
      await supabase.from("historico").insert({
        entidade: "carga", entidade_id: id, acao: "status",
        descricao: `Carga #${numero} → ${CARGA_STATUS_LABEL[status]}`,
      });
    },
    onSuccess: () => { toast.success("Status atualizado"); qc.invalidateQueries(); },
    onError: (e: any) => toast.error(e.message),
  });

  if (nested) return <Outlet />;
  const totals = (c: any) => (c.notas_fiscais ?? []).reduce((t: { peso: number; vol: number }, n: any) => ({ peso: t.peso + Number(n.peso || 0), vol: t.vol + Number(n.volumes || 0) }), { peso: 0, vol: 0 });
  const cities = (c: any) => loadCities(c.notas_fiscais ?? [], c.mapa_layout).join(" → ");
  const get: Record<string, (c: any) => string> = {
    cid: cities,
    num: (c) => `#${c.numero}`, data: (c) => fmtDate(c.created_at) ?? "", mot: (c) => c.motoristas?.nome ?? "", vei: (c) => c.veiculos?.placa ?? "",
    notas: (c) => String(c.notas_fiscais?.length ?? 0), peso: (c) => fmtKg(totals(c).peso), vol: (c) => fmtNum(totals(c).vol),
    baixas: (c) => { const p = loadDeliveryProgress(c.notas_fiscais, c.carga_retornos?.length ?? 0); return `${p.delivered}/${p.total} (${p.percent}%)${p.returned ? ` · ${p.returned} ${p.returned === 1 ? "voltou" : "voltaram"}` : ""}`; },
    status: (c) => CARGA_STATUS_LABEL[c.status] ?? c.status, sit: (c) => LOAD_STATE_LABEL[c.situacao] ?? c.situacao,
  };
  const numeric: Record<string, (c: any) => number> = { num: (c) => Number(c.numero), data: (c) => Date.parse(c.created_at), notas: (c) => c.notas_fiscais?.length ?? 0, baixas: (c) => loadDeliveryProgress(c.notas_fiscais, c.carga_retornos?.length ?? 0).percent, peso: (c) => totals(c).peso, vol: (c) => totals(c).vol };
  const base = cargas.filter(c => stateF === "todas" || c.situacao === stateF);
  const filteredRows = applyColumnFilters(base, cf, get);
  const rows = sort ? sortRows(filteredRows, sort, get, numeric) : sortCargasFluxo(filteredRows);
  const th = (k: string, label: string, cls = "") => <FilterTh label={label} colKey={k} className={cls} options={() => cascadeOptions(base, cf, get, k)} filters={cf} setFilters={setCf} sort={sort} setSort={setSort} />;
  const open = (id: string) => navigate({ to: "/cargas/$id", params: { id } });
  const wanted = search.aba ?? (planos.length ? "planejamentos" : "montadas");
  const aba = wanted === "assistente" && !canWrite ? "planejamentos" : wanted;
  const tab = (k: "planejamentos" | "montadas" | "assistente", label: string) => <button type="button" role="tab" aria-selected={aba === k}
    className={`px-3 py-2 text-sm font-semibold whitespace-nowrap border-b-2 ${aba === k ? "border-brand-accent text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
    onClick={() => navigate({ to: ".", search: { aba: k } })}>{label}</button>;
  return (
    <div>
      <PageHeader title="Montagem de Cargas" subtitle={aba === "assistente" ? "A assistente aprende com as cargas que já saíram e sugere a montagem • você confere e confirma" : aba === "planejamentos" ? `${planos.length} planejamento(s) ativo(s) • organização preliminar, sem carga oficial` : `${rows.length} carga(s)`}
        actions={aba === "montadas" ? <div className="flex items-center gap-2">{(hasActiveFilters(cf) || sort) && <Button size="sm" variant="ghost" className="h-9" onClick={() => { setCf({}); setSort(null); }}><X className="h-4 w-4 mr-1" />Limpar filtros</Button>}<LoadStateFilter value={stateF} onChange={setStateF} /></div> : undefined} />
      <div role="tablist" className="mb-3 flex gap-1 overflow-x-auto border-b">{tab("planejamentos", `Planejamentos (${planos.length})`)}{tab("montadas", "Cargas Montadas")}{canWrite && tab("assistente", "Assistente de montagem")}</div>
      {aba === "assistente" ? <LoadAssistant /> : aba === "planejamentos" ? <PlanningBoard focus={search.p} /> :
      <div className="bg-card border rounded-md overflow-hidden">
        <div className="max-h-[calc(100vh-180px)] overflow-auto">
          <table className="table-erp">
            <thead>
              <tr>
                {th("num", "Carga")}{th("data", "Data")}{th("mot", "Motorista")}{th("vei", "Veículo")}{th("cid", "Cidades")}
                {th("notas", "Notas", "text-right")}{th("baixas", "Entregas")}{th("peso", "Peso", "text-right")}{th("vol", "Volumes", "text-right")}
                {th("status", "Status")}{th("sit", "Situação")}
                <th className="w-12 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c: any) => {
                const t = totals(c);
                const podeStatus = canWrite && c.situacao === "ativa" && c.status !== "finalizada";
                const proximos = Object.entries(CARGA_STATUS_LABEL).filter(([v]) => v !== c.status && (c.status !== "em_rota" || v === "finalizada"));
                return (
                  <tr key={c.id} className="cursor-pointer" title="Clique para abrir a carga" onClick={() => open(c.id)}>
                    <td className="font-mono font-semibold"><Link to="/cargas/$id" params={{ id: c.id }} className="text-primary hover:underline" onClick={(e) => e.stopPropagation()}>#{c.numero}</Link></td>
                    <td>{fmtDate(c.created_at)}</td>
                    <td>{c.motoristas?.nome ?? "—"}</td>
                    <td className="font-mono">{c.veiculos?.placa ?? "—"}</td>
                    <td className="max-w-[320px]"><span title={cities(c)} className="line-clamp-2">{cities(c) || "—"}</span></td>
                    <td className="text-right">{c.notas_fiscais?.length ?? 0}</td>
                    <td>{["em_rota", "finalizada"].includes(c.status) ? <LoadDeliveryProgress notes={c.notas_fiscais} returned={c.carga_retornos?.length ?? 0} /> : <span className="text-muted-foreground">—</span>}</td>
                    <td className="text-right">{fmtKg(t.peso)}</td>
                    <td className="text-right">{fmtNum(t.vol)}</td>
                    <td><span className="inline-flex items-center gap-1.5">{c.status === "em_rota" && c.situacao === "ativa" && <LiveDot label="Carga em rota agora" />}<StatusBadge className={STATUS_COLOR[c.status]}>{CARGA_STATUS_LABEL[c.status]}</StatusBadge></span></td>
                    <td>{LOAD_STATE_LABEL[c.situacao]}</td>
                    <td className="text-right" onClick={(e) => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Ações da carga #${c.numero}`} title="Ações"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => open(c.id)}><FolderOpen className="h-4 w-4" />Abrir</DropdownMenuItem>
                          {canWrite && canEditOutboundLoad(c) && <DropdownMenuItem onSelect={() => setEditing(c)}><Pencil className="h-4 w-4" />Editar</DropdownMenuItem>}
                          {podeStatus && <><DropdownMenuSeparator /><DropdownMenuLabel className="text-xs text-muted-foreground">Mudar status</DropdownMenuLabel>
                            {proximos.map(([v, l]) => <DropdownMenuItem key={v} onSelect={() => updStatus.mutate({ id: c.id, status: v, numero: c.numero })}><ArrowRightCircle className="h-4 w-4" />{l}</DropdownMenuItem>)}</>}
                          {canWrite && c.situacao !== "excluida" && <><DropdownMenuSeparator /><LoadLifecycleItems kind="saida" state={c.situacao} status={c.status} onPick={(action) => setLifecycle({ id: c.id, action })} /></>}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr><td colSpan={12} className="text-center text-muted-foreground py-8">Nenhuma carga encontrada</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>}
      {editing && <EditarCargaDialog carga={editing} onClose={() => setEditing(null)} />}
      {lifecycle && <LoadActionDialog id={lifecycle.id} kind="saida" action={lifecycle.action} onClose={() => setLifecycle(null)} />}
    </div>
  );
}
