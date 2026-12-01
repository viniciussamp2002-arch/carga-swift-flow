import { pageHead } from "@/lib/page-head";
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { CARGA_STATUS_LABEL, fmtDate, fmtKg, fmtNum } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useState } from "react";
import { LoadLifecycleActions, LoadStateFilter } from "@/components/LoadLifecycle";
import { LOAD_STATE_LABEL } from "@/lib/load-lifecycle";
import { EditarCargaButton } from "@/components/OutboundLoadActions";
import { PlanningBoard } from "@/components/PlanningBoard";
import { usePlanejamentos } from "@/components/Planning";

export const Route = createFileRoute("/_authenticated/cargas")({
  head: () => pageHead("Montagem de Cargas", "Organização de notas para expedição e entrega."), component: CargasPage,
  validateSearch: (s: Record<string, unknown>): { aba?: "planejamentos" | "montadas"; p?: string } => ({
    ...(s["aba"] === "planejamentos" || s["aba"] === "montadas" ? { aba: s["aba"] } : {}),
    ...(typeof s["p"] === "string" && s["p"] ? { p: s["p"] } : {}),
  }) });

const STATUS_COLOR: Record<string, string> = {
  separacao: "bg-warning/15 text-warning-foreground border-warning/40",
  carregamento: "bg-warning/25 text-warning-foreground border-warning/50",
  em_rota: "bg-primary/15 text-primary border-primary/30",
  finalizada: "bg-success/15 text-success border-success/30",
};

function CargasPage() {
  const nested = useRouterState({ select: state => state.location.pathname.startsWith("/cargas/") });
  const { canWrite } = useAuth();
  const qc = useQueryClient();
  const [stateF, setStateF] = useState("ativa");
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: planos = [] } = usePlanejamentos(!nested);
  const { data: cargas = [] } = useQuery({
    queryKey: ["cargas"],
    queryFn: async () => {
      const { data } = await supabase
        .from("cargas")
        .select("*, motoristas:motorista_id(nome), veiculos:veiculo_id(placa), notas_fiscais(id, peso, volumes)")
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
  const rows = cargas.filter(c => stateF === "todas" || c.situacao === stateF);
  const aba = search.aba ?? (planos.length ? "planejamentos" : "montadas");
  const tab = (k: "planejamentos" | "montadas", label: string) => <button type="button" role="tab" aria-selected={aba === k}
    className={`px-3 py-2 text-sm font-semibold whitespace-nowrap border-b-2 ${aba === k ? "border-brand-accent text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
    onClick={() => navigate({ to: ".", search: { aba: k } })}>{label}</button>;
  return (
    <div>
      <PageHeader title="Montagem de Cargas" subtitle={aba === "planejamentos" ? `${planos.length} planejamento(s) ativo(s) • organização preliminar, sem carga oficial` : `${rows.length} carga(s)`}
        actions={aba === "montadas" ? <LoadStateFilter value={stateF} onChange={setStateF} /> : undefined} />
      <div role="tablist" className="mb-3 flex gap-1 border-b">{tab("planejamentos", `Planejamentos (${planos.length})`)}{tab("montadas", "Cargas Montadas")}</div>
      {aba === "planejamentos" ? <PlanningBoard focus={search.p} /> :
      <div className="bg-card border rounded-md overflow-hidden">
        <div className="max-h-[calc(100vh-180px)] overflow-auto">
          <table className="table-erp">
            <thead>
              <tr>
                <th>#</th><th>Data</th><th>Motorista</th><th>Veículo</th>
                <th className="text-right">Notas</th>
                <th className="text-right">Peso</th>
                <th className="text-right">Volumes</th>
                <th>Status</th>
                <th>Situação</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c: any) => {
                const totPeso = c.notas_fiscais?.reduce((s: number, n: any) => s + Number(n.peso || 0), 0) ?? 0;
                const totVol = c.notas_fiscais?.reduce((s: number, n: any) => s + Number(n.volumes || 0), 0) ?? 0;
                return (
                  <tr key={c.id}>
                    <td className="font-mono font-semibold">#{c.numero}</td>
                    <td>{fmtDate(c.created_at)}</td>
                    <td>{c.motoristas?.nome ?? "—"}</td>
                    <td className="font-mono">{c.veiculos?.placa ?? "—"}</td>
                    <td className="text-right">{c.notas_fiscais?.length ?? 0}</td>
                    <td className="text-right">{fmtKg(totPeso)}</td>
                    <td className="text-right">{fmtNum(totVol)}</td>
                    <td><StatusBadge className={STATUS_COLOR[c.status]}>{CARGA_STATUS_LABEL[c.status]}</StatusBadge></td>
                    <td>{LOAD_STATE_LABEL[c.situacao]}</td>
                    <td className="flex gap-1.5">
                      <Link to="/cargas/$id" params={{ id: c.id }}>
                        <Button size="sm" variant="outline" className="h-7 text-xs">Abrir</Button>
                      </Link>
                      <EditarCargaButton carga={c} />
                      <LoadLifecycleActions id={c.id} kind="saida" state={c.situacao} status={c.status} />
                      {canWrite && c.situacao === "ativa" && c.status !== "finalizada" && (
                        <Select onValueChange={(v) => updStatus.mutate({ id: c.id, status: v, numero: c.numero })}>
                          <SelectTrigger className="h-7 text-xs w-32">
                            <SelectValue placeholder="Avançar..." />
                          </SelectTrigger>
                          <SelectContent>
                            {Object.entries(CARGA_STATUS_LABEL).filter(([v]) => c.status !== "em_rota" || v === "finalizada").map(([v, l]) => (
                              <SelectItem key={v} value={v}>{l}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr><td colSpan={10} className="text-center text-muted-foreground py-8">Nenhuma carga nesta situação</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>}
    </div>
  );
}
