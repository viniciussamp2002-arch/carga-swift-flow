import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { openConsulta, useConsulta } from "@/lib/consulta-store";
import { useAuth } from "@/hooks/useAuth";
import { useClientAliases } from "@/hooks/useClientAliases";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CanhotoButtons } from "@/components/Canhoto";
import { OC_STATUS_LABEL, OC_TIPO_LABEL } from "@/lib/occurrence-rules";
import { fiscalItems } from "@/lib/returns-rules";
import { suggestBillingDocument, BILLING_DOC_LABEL } from "@/lib/billing-doc";
import { AG_STATUS_LABEL } from "@/lib/agenda";
import { CARGA_STATUS_LABEL, NOTA_STATUS_LABEL, fmtBRL, fmtDate, fmtDateTime, fmtKg, fmtNum } from "@/lib/format";
import { toast } from "sonner";

/** Discreet underlined NF number that opens the shared consultation panel; identified by the note id, never by number alone. */
export function NotaLink({ id, numero, className = "" }: { id: string | null | undefined; numero: string | number | null | undefined; className?: string }) {
  if (!id) return <span className={className}>{numero ?? "—"}</span>;
  return <button type="button" className={`underline decoration-dotted underline-offset-2 hover:text-primary text-left ${className}`}
    onClick={(e) => { e.stopPropagation(); openConsulta({ kind: "nota", id }); }}>{numero ?? "—"}</button>;
}

/** Several NF numbers in one cell, each with its own link. */
export function NotaLinks({ notas }: { notas: { id: string; numero: string }[] }) {
  return <span className="inline-flex flex-wrap gap-x-1">{notas.map((n, i) => <span key={n.id}><NotaLink id={n.id} numero={n.numero} />{i < notas.length - 1 ? "," : ""}</span>)}</span>;
}

export function CargaLink({ id, numero }: { id: string | null | undefined; numero: number | string | null | undefined }) {
  if (!id) return <span className="text-muted-foreground">—</span>;
  return <button type="button" className="underline decoration-dotted underline-offset-2 hover:text-primary"
    onClick={(e) => { e.stopPropagation(); openConsulta({ kind: "carga", id }); }}>#{numero}</button>;
}

/** Mounted once in the app shell; closing keeps the underlying screen, filters and scroll untouched. */
export function ConsultaHost() {
  const c = useConsulta();
  return <Sheet open={!!c} onOpenChange={(o) => { if (!o) openConsulta(null); }}>
    <SheetContent side="right" className="w-full sm:max-w-2xl overflow-y-auto">
      {c?.kind === "nota" && <NotaResumo id={c.id} />}
      {c?.kind === "carga" && <CargaResumo id={c.id} />}
    </SheetContent>
  </Sheet>;
}

function Sec({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="border-t pt-3 mt-3"><h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">{title}</h3>{children}</section>;
}
function KV({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="text-sm"><span className="text-muted-foreground">{k}: </span><span className="font-medium break-words">{v ?? "—"}</span></div>;
}

function NotaResumo({ id }: { id: string }) {
  const { canFinance, canWrite } = useAuth();
  const alias = useClientAliases();
  const { data: n, isPending } = useQuery({
    queryKey: ["consulta-nota", id],
    queryFn: async () => {
      const r = await supabase.from("notas_fiscais").select("*, entrada:carga_entrada_id(numero_transporte,transportadora,fornecedor,data_chegada), carga:carga_id(id,numero,status,placa,conferente,motoristas:motorista_id(nome),veiculos:veiculo_id(placa,modelo)), agendamentos(*), entregas(*), ocorrencias(*)").eq("id", id).maybeSingle();
      if (r.error) throw r.error;
      return r.data as any;
    },
  });
  const { data: extra } = useQuery({
    queryKey: ["consulta-nota-extra", id],
    queryFn: async () => {
      const [docs, hist, cob] = await Promise.all([
        supabase.from("comprovantes").select("id,storage_path,tipo_documento,status,capturado_em,data_entrega,revisado_em").eq("nota_id", id).order("capturado_em", { ascending: false }),
        supabase.from("historico").select("id,acao,descricao,created_at").eq("entidade_id", id).order("created_at", { ascending: false }).limit(50),
        supabase.from("documentos_cobranca_nota").select("*").eq("nota_id", id).maybeSingle(),
      ]);
      return { docs: docs.data ?? [], hist: hist.data ?? [], cob: cob.data };
    },
  });
  const { data: frete } = useQuery({
    queryKey: ["consulta-nota-frete", id], enabled: canFinance,
    queryFn: async () => (await supabase.from("financeiro").select("valor_frete,estado_frete,previsao,calculos_frete(total)").eq("nota_fiscal_id", id).maybeSingle()).data as any,
  });
  if (isPending) return <p className="text-sm p-4">Carregando…</p>;
  if (!n) return <p className="text-sm p-4">Nota não encontrada.</p>;
  const nome = alias(n.cliente, n.cnpj_destinatario);
  const entrega = [...(n.entregas ?? [])].filter((e: any) => e.resultado === "entregue").sort((a: any, b: any) => b.data_evento.localeCompare(a.data_evento))[0];
  const ag = n.agendamentos?.[0] ?? (Array.isArray(n.agendamentos) ? null : n.agendamentos);
  const local = n.status === "entregue" ? "Entregue" : n.carga_id ? `Montada na carga #${n.carga?.numero}` : n.recebida ? "No depósito" : "Em trânsito (carga de entrada)";
  return <div>
    <SheetHeader><SheetTitle>NF {n.numero}{n.serie ? ` · série ${n.serie}` : ""}</SheetTitle></SheetHeader>
    <Sec title="Informações gerais">
      <div className="grid sm:grid-cols-2 gap-1">
        <KV k="Chave de acesso" v={<span className="font-mono text-xs">{n.chave_nfe ?? "—"}</span>} />
        <KV k="Fornecedor" v={n.fornecedor} />
        <KV k="Cliente" v={nome} />
        {nome !== n.cliente && <KV k="Razão social original" v={n.cliente} />}
        <KV k="Cidade / UF" v={`${n.cidade}/${n.uf ?? ""}`} />
        <KV k="Peso" v={fmtKg(n.peso)} />
        <KV k="Volumes" v={fmtNum(n.volumes)} />
        <KV k="Valor da nota" v={fmtBRL(n.valor)} />
        <KV k="Transporte de entrada" v={n.entrada ? `${n.entrada.numero_transporte} · ${n.entrada.transportadora}` : "—"} />
        <KV k="Emissão" v={fmtDate(n.data_emissao && n.data_emissao + "T12:00")} />
        <KV k="Recebimento" v={fmtDateTime(n.recebida_em) || fmtDate(n.data_chegada && n.data_chegada + "T12:00")} />
      </div>
    </Sec>
    <Sec title="Produtos">
      {fiscalItems(n.itens_xml).length ? <table className="table-erp w-full"><thead><tr><th>Código</th><th>Descrição</th><th className="text-right">Qtd</th><th>Un.</th></tr></thead><tbody>
        {fiscalItems(n.itens_xml).map((i) => <tr key={i.numero}><td className="font-mono">{i.codigo}</td><td>{i.descricao}</td><td className="text-right">{fmtNum(i.quantidade, 3)}</td><td>{i.unidade}</td></tr>)}
      </tbody></table> : <p className="text-sm text-muted-foreground">Produtos do XML não armazenados para esta nota.</p>}
    </Sec>
    <Sec title="Situação operacional">
      <div className="grid sm:grid-cols-2 gap-1">
        <KV k="Status" v={NOTA_STATUS_LABEL[n.status] ?? n.status} />
        <KV k="Localização" v={local} />
        <KV k="Previsão de entrega" v={fmtDate(n.previsao_entrega && n.previsao_entrega + "T12:00") || "—"} />
        <KV k="Agendamento" v={ag ? `${AG_STATUS_LABEL[ag.status] ?? ag.status}${ag.data_agendada ? ` · ${fmtDate(ag.data_agendada + "T12:00")}` : ""}` : "Não exige"} />
        <KV k="Carga de saída" v={n.carga ? <CargaLink id={n.carga.id} numero={n.carga.numero} /> : "—"} />
        <KV k="Motorista" v={n.carga?.motoristas?.nome} />
        <KV k="Veículo / placa" v={n.carga ? `${n.carga.placa || n.carga.veiculos?.placa || "—"}${n.carga.veiculos?.modelo ? ` · ${n.carga.veiculos.modelo}` : ""}` : "—"} />
        <KV k="Data da entrega" v={entrega ? fmtDateTime(entrega.data_evento) : "—"} />
      </div>
    </Sec>
    <Sec title={`Ocorrências (${n.ocorrencias?.length ?? 0})`}>
      {(n.ocorrencias ?? []).length ? <ul className="space-y-1 text-sm">{n.ocorrencias.map((o: any) => <li key={o.id} className="border rounded p-2">
        <b>{OC_TIPO_LABEL[o.tipo] ?? o.tipo}</b> · {OC_STATUS_LABEL[o.status] ?? o.status} · {fmtDateTime(o.data_ocorrencia)}
        {o.produto_descricao && <div className="text-xs">Produto: {o.produto_codigo} {o.produto_descricao}{o.quantidade_item ? ` · ${fmtNum(o.quantidade_item, 3)}` : ""}</div>}
        <div className="text-xs">{o.descricao}</div>
      </li>)}</ul> : <p className="text-sm text-muted-foreground">Nenhuma ocorrência.</p>}
    </Sec>
    <Sec title="Documentos">
      {(extra?.docs ?? []).length ? <ul className="space-y-1 text-sm">{extra!.docs.map((d: any) => <li key={d.id} className="flex flex-wrap items-center gap-2">
        <span>{d.tipo_documento} · {d.status} · {fmtDateTime(d.capturado_em)}</span><CanhotoButtons canhoto={d} numero={n.numero} />
      </li>)}</ul> : <p className="text-sm text-muted-foreground">Nenhum canhoto ou comprovante.</p>}
    </Sec>
    <DocumentoCobranca nota={n} atual={extra?.cob} editable={canWrite || canFinance} />
    {canFinance && <Sec title="Frete (interno)"><KV k="Frete" v={frete?.calculos_frete?.total == null ? "Cálculo pendente" : fmtBRL(frete.valor_frete)} /></Sec>}
    <Sec title="Histórico">
      {(extra?.hist ?? []).length ? <ul className="space-y-1 text-xs">{extra!.hist.map((h: any) => <li key={h.id}><span className="text-muted-foreground">{fmtDateTime(h.created_at)}</span> — {h.descricao}</li>)}</ul> : <p className="text-sm text-muted-foreground">Sem movimentações registradas.</p>}
    </Sec>
  </div>;
}

/** CT-e / NFS-e number shared by the consultation panel and Finance: one record per note. */
export function DocumentoCobranca({ nota, atual, editable }: { nota: any; atual: any; editable: boolean }) {
  const qc = useQueryClient();
  const [tipo, setTipo] = useState<string>(atual?.tipo ?? suggestBillingDocument(nota.cidade, nota.uf));
  const [numero, setNumero] = useState<string>(atual?.numero ?? "");
  useEffect(() => { setTipo(atual?.tipo ?? suggestBillingDocument(nota.cidade, nota.uf)); setNumero(atual?.numero ?? ""); }, [atual?.tipo, atual?.numero, nota.id]);
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!numero.trim()) { toast.error("Informe o número do documento"); return; }
    setBusy(true);
    const r = await supabase.from("documentos_cobranca_nota").upsert({ nota_id: nota.id, tipo, numero: numero.trim() });
    setBusy(false);
    if (r.error) toast.error(r.error.message); else { toast.success("Documento registrado"); qc.invalidateQueries({ queryKey: ["consulta-nota-extra", nota.id] }); qc.invalidateQueries({ queryKey: ["docs-cobranca"] }); }
  }
  return <Sec title="Documento de Transporte / Cobrança">
    {editable ? <div className="flex flex-wrap gap-2 items-end">
      <select aria-label="Tipo de documento" className="h-9 border rounded px-2 bg-background" value={tipo} onChange={(e) => setTipo(e.target.value)}>
        {Object.entries(BILLING_DOC_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <Input aria-label="Número do documento" className="h-9 w-48" value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="Número" />
      <Button size="sm" disabled={busy} onClick={save}>Salvar</Button>
      {!atual && <span className="text-xs text-muted-foreground">Sugestão: {BILLING_DOC_LABEL[suggestBillingDocument(nota.cidade, nota.uf)]}</span>}
    </div> : <KV k={atual ? BILLING_DOC_LABEL[atual.tipo] ?? atual.tipo : "Documento"} v={atual?.numero ?? "Não informado"} />}
  </Sec>;
}

function CargaResumo({ id }: { id: string }) {
  const { canFinance } = useAuth();
  const alias = useClientAliases();
  const { data, isPending } = useQuery({
    queryKey: ["consulta-carga", id],
    queryFn: async () => {
      const [c, notas, docs] = await Promise.all([
        supabase.from("cargas").select("*, motoristas:motorista_id(nome), veiculos:veiculo_id(placa,modelo)").eq("id", id).maybeSingle(),
        supabase.from("notas_fiscais").select("id,numero,cliente,cnpj_destinatario,cidade,uf,peso,volumes,status,ocorrencias(id,status)").eq("carga_id", id).order("numero"),
        supabase.from("comprovantes").select("nota_id,status").eq("carga_id", id).eq("status", "pendente"),
      ]);
      if (c.error) throw c.error;
      return { carga: c.data as any, notas: (notas.data ?? []) as any[], pendentes: new Set((docs.data ?? []).map((d: any) => d.nota_id)) };
    },
  });
  const { data: fretes = [] } = useQuery({
    queryKey: ["consulta-carga-frete", id], enabled: canFinance && !!data?.notas.length,
    queryFn: async () => (await supabase.from("financeiro").select("nota_fiscal_id,valor_frete,calculos_frete(total)").in("nota_fiscal_id", data!.notas.map((n) => n.id))).data ?? [],
  });
  if (isPending) return <p className="text-sm p-4">Carregando…</p>;
  if (!data?.carga) return <p className="text-sm p-4">Carga não encontrada.</p>;
  const { carga, notas, pendentes } = data;
  const entregues = notas.filter((n) => n.status === "entregue").length;
  const ocorr = notas.reduce((s, n) => s + (n.ocorrencias?.length ?? 0), 0);
  const peso = notas.reduce((s, n) => s + Number(n.peso || 0), 0);
  const vol = notas.reduce((s, n) => s + Number(n.volumes || 0), 0);
  const pend = fretes.some((f: any) => f.calculos_frete?.total == null) || fretes.length < notas.length;
  return <div>
    <SheetHeader><SheetTitle>Carga #{carga.numero}</SheetTitle></SheetHeader>
    <div className="grid sm:grid-cols-2 gap-1 mt-3">
      <KV k="Status" v={CARGA_STATUS_LABEL[carga.status] ?? carga.status} />
      <KV k="Data" v={fmtDate(carga.data_prevista_saida && carga.data_prevista_saida + "T12:00") || "—"} />
      <KV k="Motorista" v={carga.motoristas?.nome} />
      <KV k="Veículo / placa" v={`${carga.placa || carga.veiculos?.placa || "—"}${carga.veiculos?.modelo ? ` · ${carga.veiculos.modelo}` : ""}`} />
      <KV k="Conferente" v={carga.conferente} />
      <KV k="Notas" v={notas.length} />
      <KV k="Peso total" v={fmtKg(peso)} />
      <KV k="Volumes totais" v={fmtNum(vol)} />
      <KV k="Entregues" v={entregues} />
      <KV k="Pendentes" v={notas.length - entregues} />
      <KV k="Aguardando análise" v={pendentes.size} />
      <KV k="Ocorrências" v={ocorr} />
    </div>
    <div className="mt-3"><div className="text-xs mb-1">Progresso das entregas: {entregues}/{notas.length}</div>
      <div className="h-2 bg-muted rounded"><div className="h-2 bg-success rounded" style={{ width: `${notas.length ? (entregues / notas.length) * 100 : 0}%` }} /></div></div>
    {canFinance && <Sec title="Frete total (interno)"><KV k="Frete" v={pend ? "Cálculo pendente em parte das notas" : fmtBRL(fretes.reduce((s: number, f: any) => s + Number(f.valor_frete || 0), 0))} /></Sec>}
    <Sec title="Notas fiscais">
      <table className="table-erp w-full"><thead><tr><th>NF</th><th>Cliente</th><th>Cidade</th><th className="text-right">Peso</th><th className="text-right">Vol</th><th>Status</th></tr></thead><tbody>
        {notas.map((n) => <tr key={n.id}><td><NotaLink id={n.id} numero={n.numero} /></td><td>{alias(n.cliente, n.cnpj_destinatario)}</td><td>{n.cidade}/{n.uf}</td><td className="text-right">{fmtNum(n.peso, 3)}</td><td className="text-right">{n.volumes}</td><td>{NOTA_STATUS_LABEL[n.status]}{pendentes.has(n.id) ? " · aguardando análise" : ""}</td></tr>)}
      </tbody></table>
    </Sec>
  </div>;
}
