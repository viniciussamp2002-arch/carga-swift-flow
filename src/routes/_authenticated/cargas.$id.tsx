import { pageHead } from "@/lib/page-head";
import { OcorrenciaBadge } from "@/components/Ocorrencias";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import {
  CARGA_STATUS_LABEL, NOTA_STATUS_COLOR, NOTA_STATUS_LABEL,
  fmtDate, fmtDateTime, fmtKg, fmtNum,
} from "@/lib/format";
import { ArrowLeft, History, Wallet } from "lucide-react";
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { LoadLifecycleActions, LoadStateInfo } from "@/components/LoadLifecycle";
import { ReceivingHistory } from "@/components/ReceivingDocuments";
import { EditarCargaButton, RemoverNotaCargaButton, RetornoNotaButton } from "@/components/OutboundLoadActions";
import { ColocarEmRotaButton, FinanceiroCarga, MapaEditor, RegistroMapa } from "@/components/LoadAssembly";
import { NotaLink } from "@/components/Consulta";
import { BaixaEntregaButton } from "@/components/BaixaDiretaDialog";
import { RecusaNotaButton } from "@/components/Refusal";
import { LoadRouteButton } from "@/components/LoadRoute";
import { useClientAliases } from "@/hooks/useClientAliases";
import { PackagePlus } from "lucide-react";
import { PedidosAnexados } from "@/components/PedidoReservas";
import { useAuth } from "@/hooks/useAuth";
import { CteCell, useNoteDocs } from "@/components/CteImport";

export const Route = createFileRoute("/_authenticated/cargas/$id")({
  head: () => pageHead("Detalhes da Carga", "Notas, motorista e veículo da carga de saída."), component: CargaDetail });

function CargaDetail() {
  const { id } = Route.useParams();
  const alias = useClientAliases();
  const { canWrite } = useAuth();
  const noteDocs = useNoteDocs();
  const [panel, setPanel] = useState<"history" | "finance" | null>(null);
  const { data: carga } = useQuery({
    queryKey: ["carga", id],
    queryFn: async () => {
      const { data } = await supabase.from("cargas")
        .select("*, motoristas:motorista_id(nome,telefone), veiculos:veiculo_id(placa,modelo,marca)")
        .eq("id", id).single();
      return data;
    },
  });
  const { data: notas = [] } = useQuery({
    queryKey: ["carga-notas", id],
    queryFn: async () => (await supabase.from("notas_fiscais").select("*").eq("carga_id", id)).data ?? [],
  });

  const { data: retornos = [] } = useQuery({
    queryKey: ["carga-retornos", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("carga_retornos")
        .select("id, tipo, motivo, created_at, registrado_por_nome, nota:nota_id(id, numero, cliente, cnpj_destinatario, cidade, uf, peso, volumes)")
        .eq("carga_id", id).order("created_at");
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  if (!carga) return <div className="p-4 text-sm text-muted-foreground">Carregando...</div>;

  const totPeso = notas.reduce((s: number, n: any) => s + Number(n.peso || 0), 0);
  const totVol = notas.reduce((s: number, n: any) => s + Number(n.volumes || 0), 0);

  return (
    <div>
      <Link to="/cargas" search={{ aba: "montadas" }} className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 mb-2">
        <ArrowLeft className="h-3 w-3" />Voltar
      </Link>
      <PageHeader
        title={`Carga #${carga.numero}`}
        subtitle={`Criada em ${fmtDateTime(carga.created_at)} • ${CARGA_STATUS_LABEL[carga.status]}`}
        actions={<div className="flex flex-wrap gap-2"><ColocarEmRotaButton carga={carga} notas={notas} />{carga.situacao === "ativa" && ["separacao", "carregamento"].includes(carga.status) && <Link to="/notas"><Button size="sm" variant="outline" className="h-7 text-xs"><PackagePlus className="h-3.5 w-3.5 mr-1" />Adicionar notas</Button></Link>}<EditarCargaButton carga={carga} /><LoadLifecycleActions id={id} kind="saida" state={carga.situacao} status={carga.status} /></div>}
      />
      <LoadStateInfo load={carga} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <Info label="Motorista" value={carga.motoristas?.nome ?? "—"} sub={carga.motoristas?.telefone} />
        <Info label="Veículo / placa" value={carga.placa || carga.veiculos?.placa || "—"} sub={`${carga.veiculos?.marca ?? ""} ${carga.veiculos?.modelo ?? ""}${carga.conferente ? ` • Conferente: ${carga.conferente}` : ""}`} />
        <Info label="Data prevista" value={fmtDate(carga.data_prevista_saida)} />
        <Info label="Totais" value={`${notas.length} notas${retornos.length ? ` + ${retornos.length} ${retornos.length === 1 ? "retorno/recusa" : "retornos/recusas"}` : ""}`} sub={`${fmtKg(totPeso)} • ${fmtNum(totVol)} vol`} />
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        <Button variant="outline" size="sm" onClick={() => setPanel("history")}><History className="h-4 w-4 mr-2" />Histórico da carga</Button>
        <Button variant="outline" size="sm" onClick={() => setPanel("finance")}><Wallet className="h-4 w-4 mr-2" />Resumo financeiro</Button>
        <LoadRouteButton carga={carga} notas={notas} retornos={retornos} />
      </div>
      <MapaEditor key={`${carga.id}-${carga.updated_at}`} carga={carga} notas={notas} />
      <div className="bg-card border rounded-md overflow-hidden mb-4">
        <div className="px-3 py-2 border-b text-sm font-semibold">Notas vinculadas</div>
        <table className="table-erp">
          <thead>
            <tr>
              <th>Nº NF</th><th>CT-e / NFS-e</th><th>Cliente</th><th>Cidade</th>
              <th className="text-right">Peso</th><th className="text-right">Vol</th><th>Status</th><th>Ação</th>
            </tr>
          </thead>
          <tbody>
            {notas.map((n: any) => (
              <tr key={n.id}>
                <td className="font-mono"><NotaLink id={n.id} numero={n.numero} /><OcorrenciaBadge nota={n} allowCreate={carga.situacao === "ativa"} etapa="transporte" /></td>
                <td><CteCell notas={[n]} docs={noteDocs} /></td>
                <td title={n.cliente}>{alias(n.cliente, n.cnpj_destinatario)}</td>
                <td>{n.cidade}/{n.uf}</td>
                <td className="text-right">{fmtKg(n.peso)}</td>
                <td className="text-right">{n.volumes}</td>
                <td><StatusBadge className={NOTA_STATUS_COLOR[n.status]}>{NOTA_STATUS_LABEL[n.status]}</StatusBadge></td>
                <td><div className="flex flex-wrap gap-1.5">
                  <Link to="/entregas" search={{ carga: id }}>
                    <Button size="sm" variant="outline" className="h-7 text-xs">Entregas</Button>
                  </Link>
                  <BaixaEntregaButton nota={{ ...n, cargas: carga }} />
                  <RetornoNotaButton carga={carga} nota={n} />
                  <RecusaNotaButton carga={carga} nota={n} />
                  <RemoverNotaCargaButton carga={carga} nota={n} />
                </div></td>
              </tr>
            ))}
            {retornos.map((r: any) => (
              <tr key={r.id} className="text-muted-foreground">
                <td className="font-mono"><NotaLink id={r.nota.id} numero={r.nota.numero} /></td>
                <td><CteCell notas={[r.nota]} docs={noteDocs} /></td>
                <td title={r.nota.cliente}>{alias(r.nota.cliente, r.nota.cnpj_destinatario)}</td>
                <td>{r.nota.cidade}/{r.nota.uf}</td>
                <td className="text-right">{fmtKg(r.nota.peso)}</td>
                <td className="text-right">{r.nota.volumes}</td>
                <td>{r.tipo === "recusa" ? <StatusBadge className="bg-destructive/15 text-destructive-ink border-destructive/40">Recusada</StatusBadge> : <StatusBadge className="bg-warning/15 text-warning-tint-foreground border-warning/40">Retorno</StatusBadge>}</td>
                <td className="!whitespace-normal text-xs">Voltou em {fmtDateTime(r.created_at)}{r.registrado_por_nome ? ` • ${r.registrado_por_nome}` : ""}{r.motivo ? ` • ${r.motivo}` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {carga.situacao === "ativa" && ["separacao", "carregamento"].includes(carga.status) && <PedidosAnexados cargaId={id} canWrite={canWrite} />}
      <RegistroMapa carga={carga} notas={notas} />
      <Dialog open={panel !== null} onOpenChange={(open) => { if (!open) setPanel(null); }}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-4xl max-h-[85dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{panel === "history" ? "Histórico da carga" : "Resumo financeiro"}</DialogTitle>
            <DialogDescription>Carga #{carga.numero}</DialogDescription>
          </DialogHeader>
          {panel === "history" && <ReceivingHistory loadId={id} notes={notas} />}
          {panel === "finance" && <FinanceiroCarga carga={carga} notas={notas} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Info({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="border rounded-md p-3 bg-card">
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="text-sm font-semibold mt-1">{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}
