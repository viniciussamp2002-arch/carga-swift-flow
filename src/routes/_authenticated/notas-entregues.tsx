import { useSupplierNames } from "@/hooks/useSupplierNames";
import { FilterTh } from "@/components/ColumnFilter";
import { applyColumnFilters, cascadeOptions, hasActiveFilters, sortRows, type ColFilters, type ColSort } from "@/lib/column-filters";
import { X } from "lucide-react";
import { resultadoEntrega } from "@/lib/deadline-rules";
import { NotaLink, CargaLink } from "@/components/Consulta";
import { useClientAliases } from "@/hooks/useClientAliases";
import { pageHead } from "@/lib/page-head";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { DepositoTabs } from "@/components/DepositoTabs";
import { Input } from "@/components/ui/input";
import { CanhotoButtons, useCanhotosAprovados } from "@/components/Canhoto";
import { OcorrenciaBadge } from "@/components/Ocorrencias";
import { fmtKg, fmtBRL, fmtDate } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/notas-entregues")({
  head: () => pageHead("Notas Entregues", "Notas fiscais entregues por fornecedor, com aprovação ou confirmação do escritório."),
  component: NotasEntreguesPage,
});

function NotasEntreguesPage() {
  const aliasName = useClientAliases();
  const supplierName = useSupplierNames();
  const canhotos = useCanhotosAprovados();
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  async function reverter(n: any) {
    const motivo = window.prompt(`Justificativa para reverter a aprovação da NF ${n.numero}`);
    if (!motivo) return;
    const r = await supabase.rpc("reverter_aprovacao", { _id: canhotos.get(n.id).id, _motivo: motivo });
    if (r.error) toast.error(r.error.message); else { toast.success("Aprovação revertida"); qc.invalidateQueries(); }
  }
  const [q, setQ] = useState("");
  const [cf, setCf] = useState<ColFilters>({});
  const [sort, setSort] = useState<ColSort>(null);
  const [aba, setAba] = useState<string>("");
  const { data: notas = [] } = useQuery({
    queryKey: ["notas-entregues"],
    queryFn: async () => {
      const all: any[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from("notas_fiscais")
          .select("*, cargas:carga_id(numero, motoristas:motorista_id(nome)), entregas(data_evento, resultado, observacao, modalidade, registrado_por_nome, motoristas:motorista_id(nome), veiculos:veiculo_id(placa))")
          .eq("status", "entregue").order("updated_at", { ascending: false }).range(from, from + 999);
        if (error) throw error;
        all.push(...(data ?? [])); if (!data || data.length < 1000) break;
      }
      return all;
    },
  });
  const grupos = useMemo(() => {
    const m = new Map<string, { key: string; nome: string; cnpj: string; notas: any[] }>();
    for (const n of notas) {
      const cnpj = (n.cnpj_emissor ?? "").replace(/\D/g, "");
      const key = cnpj || n.fornecedor;
      if (!m.has(key)) m.set(key, { key, nome: supplierName(n.fornecedor, n.cnpj_emissor) || "Sem fornecedor", cnpj, notas: [] });
      m.get(key)?.notas.push(n);
    }
    return [...m.values()].sort((a, b) => a.nome.localeCompare(b.nome));
  }, [notas, supplierName]);
  const atual = grupos.find(g => g.key === aba) ?? grupos[0];
  const s = q.trim().toLowerCase();
  const base = (atual?.notas ?? []).filter((n) => !s || [n.numero, n.cliente, n.cidade].some((v) => String(v ?? "").toLowerCase().includes(s)));
  const ent = (n: any) => (n.entregas ?? []).filter((x: any) => x.resultado === "entregue").sort((a: any, b: any) => b.data_evento.localeCompare(a.data_evento))[0];
  const dataEntrega = (n: any) => {
    const e = (n.entregas ?? []).filter((x: any) => x.resultado === "entregue").sort((a: any, b: any) => b.data_evento.localeCompare(a.data_evento))[0];
    return canhotos.get(n.id)?.data_entrega ?? e?.data_evento;
  };
  const get: Record<string, (n: any) => string> = {
    canhoto: n => canhotos.has(n.id) ? "Com canhoto" : "Sem canhoto", nf: n => String(n.numero ?? ""),
    cliente: n => aliasName(n.cliente, n.cnpj_destinatario), cidade: n => `${n.cidade ?? ""}${n.uf ? `/${n.uf}` : ""}`,
    modalidade: n => ent(n)?.modalidade === "baixa_direta" ? "Baixa direta (escritório)" : "Carga de saída",
    carga: n => n.cargas?.numero ? `#${n.cargas.numero}` : "—",
    motorista: n => ent(n)?.modalidade === "baixa_direta" ? ent(n)?.motoristas?.nome ?? "—" : n.cargas?.motoristas?.nome ?? "—",
    placa: n => ent(n)?.veiculos?.placa ?? "—", data: n => dataEntrega(n) ? fmtDate(dataEntrega(n)) : "—",
    prazo: n => resultadoEntrega(n.previsao_entrega_na_baixa ?? n.previsao_entrega, dataEntrega(n)), peso: n => fmtKg(n.peso), valor: n => fmtBRL(n.valor),
  };
  const numeric: Record<string, (n: any) => number> = { nf: n => Number(n.numero), carga: n => Number(n.cargas?.numero ?? 0), data: n => Date.parse(dataEntrega(n) ?? "") || 0, peso: n => Number(n.peso ?? 0), valor: n => Number(n.valor ?? 0) };
  const lista = sortRows(applyColumnFilters(base, cf, get), sort, get, numeric);
  const th = (key: string, label: string, cls = "") => <FilterTh label={label} colKey={key} className={cls} options={() => cascadeOptions(base, cf, get, key)} filters={cf} setFilters={setCf} sort={sort} setSort={setSort} />;
  return (
    <div>
      <DepositoTabs />
      <PageHeader title="Notas Entregues" subtitle={`${notas.length} nota(s) entregue(s) em ${grupos.length} fornecedor(es)`}
        actions={<div className="flex flex-wrap items-center gap-2">{(hasActiveFilters(cf) || sort) && <Button size="sm" variant="ghost" onClick={() => { setCf({}); setSort(null); }}><X className="mr-1 h-4 w-4" />Limpar filtros</Button>}<Input aria-label="Buscar notas entregues" className="h-9 w-64" placeholder="Buscar NF, cliente, cidade..." value={q} onChange={(e) => setQ(e.target.value)} /></div>} />
      {grupos.length === 0 ? <div className="bg-card border rounded-md p-8 text-center text-muted-foreground">Nenhuma nota entregue ainda</div> : <>
        <nav className="mb-3 flex gap-1 flex-wrap">
          {grupos.map((g) => (
            <Button variant="outline" key={g.key} onClick={() => { setAba(g.key); setCf({}); setSort(null); }}
              className={`px-3 py-1.5 text-sm font-semibold rounded-md border ${g.key === atual?.key ? "bg-primary text-primary-foreground border-primary" : "bg-card text-muted-foreground hover:text-foreground"}`}>
              {g.nome} <span className="opacity-70">({g.notas.length})</span>
            </Button>
          ))}
        </nav>
        {atual?.cnpj && <p className="text-xs text-muted-foreground mb-2">CNPJ {atual.cnpj}</p>}
        <div className="bg-card border rounded-md overflow-x-auto">
          <table className="table-erp">
            <thead><tr>{th("canhoto", "Canhoto")}{th("nf", "NF")}{th("cliente", "Cliente")}{th("cidade", "Cidade")}{th("modalidade", "Modalidade")}{th("carga", "Carga")}{th("motorista", "Motorista")}{th("placa", "Placa")}{th("data", "Entregue em")}{th("prazo", "Prazo")}{th("peso", "Peso", "text-right")}{th("valor", "Valor", "text-right")}{isAdmin && <th />}</tr></thead>
            <tbody>
              {lista.map((n) => (
                <tr key={n.id}>
                  <td><CanhotoButtons canhoto={canhotos.get(n.id)} numero={n.numero} /></td>
                  <td className="font-mono"><NotaLink id={n.id} numero={n.numero} /><OcorrenciaBadge nota={n} /></td>
                  <td title={n.cliente}>{aliasName(n.cliente, n.cnpj_destinatario)}</td><td>{n.cidade}{n.uf && `/${n.uf}`}</td>
                  {(() => { const e = ent(n); const direta = e?.modalidade === "baixa_direta"; return <>
                  <td title={e?.registrado_por_nome ? `Baixa por ${e.registrado_por_nome}${e.observacao ? " — " + e.observacao : ""}` : undefined}>{direta ? "Baixa direta (escritório)" : "Carga de saída"}</td>
                  <td>{n.cargas?.numero ? <CargaLink id={n.carga_id} numero={n.cargas.numero} /> : "—"}</td>
                  <td>{direta ? e.motoristas?.nome ?? "—" : n.cargas?.motoristas?.nome ?? "—"}</td>
                  <td>{e?.veiculos?.placa ?? "—"}</td></>; })()}
                  <td>{dataEntrega(n) ? fmtDate(dataEntrega(n)) : "—"}</td>
                  <td title={n.previsao_entrega_original ? `Primeira previsão: ${fmtDate(n.previsao_entrega_original + "T12:00:00")}` : undefined}>{resultadoEntrega(n.previsao_entrega_na_baixa ?? n.previsao_entrega, dataEntrega(n))}</td>
                  <td className="text-right">{fmtKg(n.peso)}</td><td className="text-right">{fmtBRL(n.valor)}</td>
                  {isAdmin && <td>{canhotos.has(n.id) && <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => reverter(n)}>Reverter aprovação</Button>}</td>}
                </tr>
              ))}
              {lista.length === 0 && <tr><td colSpan={isAdmin ? 13 : 12} className="text-center py-6 text-muted-foreground">Nenhuma nota encontrada</td></tr>}
            </tbody>
          </table>
        </div>
      </>}
    </div>
  );
}
