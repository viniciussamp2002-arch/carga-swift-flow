import { useSupplierNames } from "@/hooks/useSupplierNames";
import { pageHead } from "@/lib/page-head";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { ArrowLeft, FileDown, Printer, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FilterTh } from "@/components/ColumnFilter";
import { ServiceCells, type Services } from "@/components/NoteServices";
import { applyColumnFilters, cascadeOptions, hasActiveFilters, parseColumnSort, sortRows, type ColFilters, type ColSort, type Getters } from "@/lib/column-filters";
import { FinanceDashboard } from "@/components/FinanceDashboard";
import { PiracanjubaPending } from "@/components/PiracanjubaBilling";
import { PiracanjubaSent } from "@/components/PiracanjubaSent";
import { isPiracanjuba, sentDocuments, type PaymentAllocation, type SentItem } from "@/lib/billing-documents";
import { BanzeiroPending } from "@/components/BanzeiroBilling";
import { ItambePending, ItambeUnloading } from "@/components/ItambeBilling";
import { isItambeSupplier, itambeReceipts } from "@/lib/itambe-billing";
import { RancheiroPending } from "@/components/RancheiroBilling";
import { isRancheiroSupplier } from "@/lib/rancheiro-billing";
import { joinDistinct } from "@/lib/supplier-billing";
import { banzeiroAmounts, isBanzeiroSupplier } from "@/lib/banzeiro-billing";
import { PalletPending } from "@/components/PalletBilling";
import { CaruplastPending, CaruplastReprint } from "@/components/CaruplastBilling";
import { CARUPLAST_EMPTY, isCaruplastSupplier, type CaruplastQty } from "@/lib/caruplast-billing";
import { billingLayout, buildItalacExcelRows, buildPaquetaExcelRows, isItalacSupplier, isPaquetaSupplier, paquetaExcelTotals } from "@/lib/supplier-billing";
import { isSemaloSupplier, semaloSections, semaloSheet } from "@/lib/semalo-billing";
import { FAR_LINHARES_PRINT_COLUMNS, farLinharesPercent, isFarLinharesSupplier, openFarLinharesSheet } from "@/lib/far-linhares-billing";
import { EditableFreight } from "@/components/ManualFreight";
import { NotaLink, NotaLinks } from "@/components/Consulta";
import { useAuth } from "@/hooks/useAuth";
import { useClientAliases } from "@/hooks/useClientAliases";
import { chargedItemValue, cobrancaSaldo, financeStage, isFuginiSupplier, inPeriod, itemPayments, monthRange, supplierFinanceCards, supplierKey, type Cobranca, type FinRow, type Item, type Pagamento } from "@/lib/billing";
import { BILLING_DOC_LABEL, suggestBillingDocument } from "@/lib/billing-doc";
import { fmtBRL, fmtDate, fmtNum } from "@/lib/format";
import { tabularPdf, downloadBlob } from "@/lib/occurrence-pdf";
import { isUrbanoFormosaSupplier, isUrbanoSaoGabrielSupplier, isLopesSupplier, lopesBoletoValid, lopesAmounts, lopesReceipts, LOPES_PRINT_COLUMNS, openLopesSheet } from "@/lib/lopes-billing";
import { PrintColumnsDialog, usePrintColumns } from "@/components/PrintColumns";
import { matchesSupplierFinanceStatus } from "@/lib/supplier-finance-filter";

export const Route = createFileRoute("/_authenticated/financeiro")({
  validateSearch: (s: Record<string, unknown>): { supplierView?: string; supplierStatus?: string; supplierQuery?: string; supplierFilters?: ColFilters; supplierSort?: ColSort } => ({
    ...(typeof s["supplierView"] === "string" ? { supplierView: s["supplierView"] } : {}),
    ...(typeof s["supplierStatus"] === "string" ? { supplierStatus: s["supplierStatus"] } : {}),
    ...(typeof s["supplierQuery"] === "string" ? { supplierQuery: s["supplierQuery"] } : {}),
    ...(s["supplierFilters"] && typeof s["supplierFilters"] === "object" && !Array.isArray(s["supplierFilters"]) ? { supplierFilters: Object.fromEntries(Object.entries(s["supplierFilters"]).filter(([, v]) => Array.isArray(v) && v.every((x) => typeof x === "string"))) } : {}),
    ...(parseColumnSort(s["supplierSort"]) ? { supplierSort: parseColumnSort(s["supplierSort"]) } : {}),
  }),
  head: () => pageHead("Financeiro", "Cobranças de frete por fornecedor: pendentes de envio, enviadas e pagas."),
  component: Finance,
});

const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Fortaleza" });
const d = (v: string | null | undefined) => (v ? fmtDate(v.slice(0, 10) + "T12:00") : "—");

function useFinanceData(enabled: boolean) {
  return useQuery({
    queryKey: ["finance-billing"], enabled,
    queryFn: async () => {
      async function all<T>(fetch: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>) {
        const data: T[] = [];
        for (let from = 0; ; ) {
          const r = await fetch(from, from + 999);
          if (r.error) throw r.error;
          if (!r.data?.length) break;
          data.push(...r.data); from += r.data.length;
        }
        return { data, error: null };
      }
      const fin: any[] = [];
      for (let from = 0; ; ) {
        const r = await supabase.from("financeiro").select("*, notas_fiscais(id,numero,volumes,carga_entrada_id,grupo_importacao,carga_entrada:carga_entrada_id(numero_transporte),carga_id,cliente,cnpj_destinatario,cidade,uf,fornecedor,status,peso,valor,data_emissao,cnpj_emissor,recebida,peso_frete,destino_entrega_cidade,destino_entrega_uf,tabela_frete_id,romaneio_id,romaneio:romaneio_id(numero,data)), fornecedores(nome,cnpj,area_operacional,endereco,contatos,cidade,uf,valor_pallet,valor_carrada,valor_volume), calculos_frete(total,memoria)").order("id").range(from, from + 999);
        if (r.error) throw r.error; if (!r.data.length) break; fin.push(...r.data); from += r.data.length;
      }
      const [c, i, p, docs, dff, pal, srv, rec, allocations] = await Promise.all([
        all((from, to) => supabase.from("cobrancas").select("*").order("numero", { ascending: false }).range(from, to)),
        all((from, to) => supabase.from("cobranca_itens").select("*").order("cobranca_id").order("financeiro_id").range(from, to)),
        all((from, to) => supabase.from("cobranca_pagamentos").select("*").order("created_at").order("id").range(from, to)),
        all((from, to) => supabase.from("documentos_cobranca_nota").select("nota_id,tipo,numero").order("nota_id").range(from, to)),
        all((from, to) => supabase.from("notas_dff").select("nota_id,dff,chave_cte").order("nota_id").range(from, to)),
        all((from, to) => supabase.from("frete_pallets").select("nota_id,pallets,valor_pallet,descarga").order("nota_id").range(from, to)),
        all((from, to) => supabase.from("nota_servicos").select("nota_id,descarga,diaria").order("nota_id").range(from, to)),
        all((from, to) => supabase.from("recibos_descarga_cliente").select("id,numero,valor,situacao,data_descarga,cobrado_em,fatura_numero,recibo_descarga_cliente_notas(nota_id)").eq("cancelado", false).order("id").range(from, to)),
        all((from, to) => supabase.from("cobranca_pagamento_itens").select("*").order("pagamento_id").order("financeiro_id").range(from, to)),
      ]);
      for (const x of [c, i, p, docs, dff, pal, srv, rec, allocations]) if (x.error) throw x.error;
      const branchIds = new Set(fin.filter((f) => isPiracanjuba(f.fornecedores?.cnpj ?? f.notas_fiscais?.cnpj_emissor)).map((f) => f.fornecedor_id));
      const branchLines = sentDocuments((c.data ?? []).filter((cb) => branchIds.has(cb.fornecedor_id)), i.data ?? [], p.data ?? [], allocations.data ?? []);
      const byFin = new Map(branchLines.flatMap((l) => l.items.map((it) => [it.financeiro_id, { pago_individual: l.saldo <= 0, pago_em: l.pagamentos.filter((p) => !p.estornado).map((p) => p.data_pagamento).sort().at(-1) ?? l.cobranca.paga_em }] as const)));
      return { fin, cobrancas: (c.data ?? []) as any[], items: (i.data ?? []).map((it) => ({ ...it, ...byFin.get(it.financeiro_id) })), pagamentos: (p.data ?? []) as any[], allocations: allocations.data ?? [], docs: new Map((docs.data ?? []).map((x: any) => [x.nota_id, x])), dff: new Map((dff.data ?? []).map((x) => [x.nota_id, { dff: x.dff, chave_cte: x.chave_cte }])), pallets: new Map((pal.data ?? []).map((x) => [x.nota_id, { pallets: x.pallets == null ? null : Number(x.pallets), valor_pallet: x.valor_pallet == null ? null : Number(x.valor_pallet), descarga: Number(x.descarga) }])),
        services: { manual: new Map((srv.data ?? []).map((x) => [x.nota_id, { descarga: x.descarga == null ? null : Number(x.descarga), diaria: x.diaria == null ? null : Number(x.diaria) }])), recibos: ((rec.data ?? []) as any[]).map((x) => ({ id: x.id as string, numero: Number(x.numero), valor: Number(x.valor), notas: (x.recibo_descarga_cliente_notas ?? []).map((n: any) => n.nota_id as string), situacao: String(x.situacao ?? "nao_cobrado"), data: (x.data_descarga ?? null) as string | null, cobradoEm: (x.cobrado_em ?? null) as string | null, fatura: String(x.fatura_numero ?? "") })) } satisfies Services };
    },
  });
}

function Finance() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const supplierView = search.supplierView === "cards" ? "cards" : "rows";
  const filters = search.supplierFilters ?? {};
  const sort = search.supplierSort ?? null;
  const updateOverview = (next: Partial<typeof search>) => navigate({ to: ".", replace: true, search: (prev) => ({ ...prev, ...next }) });
  const { canFinance } = useAuth();
  const supplierName = useSupplierNames();
  const [month, setMonth] = useState(today().slice(0, 7));
  const [supplier, setSupplier] = useState<string | null>(null);
  const [reports, setReports] = useState(false);
  const [view, setView] = useState<"fornecedores" | "dashboard">("fornecedores");
  const { data, error, isPending } = useFinanceData(canFinance);
  const rows: (FinRow & { raw: any })[] = useMemo(() => (data?.fin ?? []).map((f) => ({ raw: f, fornecedor_cnpj: f.fornecedores?.cnpj ?? f.notas_fiscais?.cnpj_emissor, recebida: f.notas_fiscais?.recebida === true, id: f.id, fornecedor_id: f.fornecedor_id, previsao: f.previsao, valor_frete: Number(f.valor_frete), calculado: f.calculos_frete?.total != null || isCaruplastSupplier(f.fornecedores?.cnpj), entregue: f.notas_fiscais?.status === "entregue", fornecedor_nome: f.fornecedores?.nome ?? f.notas_fiscais?.fornecedor ?? "Sem fornecedor", data_entrega: f.data_entrega })), [data]);
  if (!canFinance) return <p>Acesso ao financeiro não autorizado.</p>;
  if (isPending) return <p className="text-sm">Carregando…</p>;
  if (error || !data) return <p className="text-sm text-destructive-ink">Não foi possível carregar o financeiro.</p>;
  const { from, to } = monthRange(month);
  const cards = supplierFinanceCards(rows, data.items, data.cobrancas, data.pagamentos, from, to);
  const namedCards = cards.map((c) => ({ ...c, nome: supplierName(c.nome, null, c.key) }));
  type Card = (typeof namedCards)[number];
  const getters: Getters<Card> = { nome: (c) => c.nome, pendente: (c) => fmtBRL(c.pendValor), enviada: (c) => fmtBRL(c.envSaldo), paga: (c) => fmtBRL(c.pagValor), calculo: (c) => String(c.pendCalculo) };
  const overviewBase = namedCards.filter((c) => matchesSupplierFinanceStatus(c, search.supplierStatus ?? "all") && c.nome.toLocaleLowerCase("pt-BR").includes((search.supplierQuery ?? "").trim().toLocaleLowerCase("pt-BR")));
  const visibleCards = sortRows(applyColumnFilters(overviewBase, filters, getters), sort, getters, { pendente: (c) => c.pendValor, enviada: (c) => c.envSaldo, paga: (c) => c.pagValor, calculo: (c) => c.pendCalculo });
  const overviewTh = (label: string, colKey: string) => <FilterTh key={colKey} label={label} colKey={colKey} filters={filters} setFilters={(supplierFilters) => updateOverview({ supplierFilters })} sort={sort} setSort={(supplierSort) => updateOverview({ supplierSort })} options={() => cascadeOptions(overviewBase, filters, getters, colKey)} />;
  if (reports) return <Reports rows={rows} data={data} back={() => setReports(false)} />;
  if (supplier) { const card = cards.find((c) => c.key === supplier); return <SupplierArea supplierKeyValue={supplier} nome={supplierName(card?.nome ?? "Fornecedor", null, card?.key)} rows={rows} data={data} back={() => setSupplier(null)} />; }
  const tabs = <div className="flex gap-1 border-b mb-3" role="tablist">{([["fornecedores", "Fornecedores"], ["dashboard", "Dashboard Financeiro"]] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} className={`px-3 py-1.5 text-sm -mb-px border-b-2 ${view === k ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{l}</button>)}</div>;
  if (view === "dashboard") return <div>
    <PageHeader title="Financeiro" subtitle="Visão gerencial consolidada — mesmos registros das cobranças por fornecedor" />
    {tabs}
    <FinanceDashboard rows={rows} data={data} onSupplier={(k) => setSupplier(k)} />
  </div>;
  return <div>
    <PageHeader title="Financeiro" subtitle="Entrega confirmada → Pendentes de envio → Enviadas para cobrança → Pagas"
      actions={<><div className="flex items-center gap-1"><Label className="text-xs">Pagamentos do mês</Label><Input aria-label="Mês dos pagamentos" type="month" className="h-9 w-40" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></div>
        <Button variant="outline" onClick={() => setReports(true)}>Relatórios</Button></>} />
    {tabs}
    <div className="flex flex-wrap items-end gap-2 mb-3">
      <div className="min-w-0 flex-1 sm:flex-none"><Label htmlFor="supplier-query" className="text-xs">Fornecedor</Label><Input id="supplier-query" aria-label="Buscar fornecedor" placeholder="Buscar fornecedor…" className="h-9 sm:w-64" value={search.supplierQuery ?? ""} onChange={(e) => updateOverview({ supplierQuery: e.target.value })} /></div>
      <div><Label htmlFor="supplier-status" className="text-xs">Situação</Label><select id="supplier-status" aria-label="Filtrar fornecedores por situação" className="block h-9 max-w-full rounded border bg-background px-2 text-sm" value={search.supplierStatus ?? "all"} onChange={(e) => updateOverview({ supplierStatus: e.target.value })}><option value="all">Todas as situações</option><option value="pendente">Pendentes de envio</option><option value="enviada">Enviadas — aguardando pagamento</option><option value="aberta">Com qualquer pendência</option><option value="calculo">Com cálculo pendente</option><option value="paga">Com pagamentos no mês</option></select></div>
      <div className="flex gap-1" role="group" aria-label="Visualização dos fornecedores"><Button variant={supplierView === "rows" ? "default" : "outline"} aria-pressed={supplierView === "rows"} onClick={() => updateOverview({ supplierView: "rows" })}>Por linha</Button><Button variant={supplierView === "cards" ? "default" : "outline"} aria-pressed={supplierView === "cards"} onClick={() => updateOverview({ supplierView: "cards" })}>Cartões</Button></div>
      {(search.supplierQuery || search.supplierStatus && search.supplierStatus !== "all" || hasActiveFilters(filters) || sort) && <Button variant="ghost" onClick={() => updateOverview({ supplierQuery: "", supplierStatus: "all", supplierFilters: {}, supplierSort: null })}>Limpar filtros</Button>}
      <span className="text-xs text-muted-foreground sm:ml-auto">{visibleCards.length} de {cards.length} fornecedor(es)</span>
    </div>
    {supplierView === "rows" ? <div className="bg-card border rounded-md overflow-auto"><table className="table-erp" aria-label="Resumo financeiro por fornecedor"><thead><tr>{overviewTh("Fornecedor", "nome")}{overviewTh("Pendentes de envio", "pendente")}{overviewTh("Enviadas para cobrança · saldo", "enviada")}{overviewTh(`Pagamentos em ${month.split("-").reverse().join("/")}`, "paga")}{overviewTh("Cálculo pendente", "calculo")}</tr></thead><tbody>
      {visibleCards.map((c) => <tr key={c.key} className="cursor-pointer" onClick={() => setSupplier(c.key)}><td className="min-w-44"><button type="button" className="text-left font-semibold text-primary underline decoration-dotted" onClick={(e) => { e.stopPropagation(); setSupplier(c.key); }}>{c.nome}</button></td><td className="text-right whitespace-nowrap"><b>{fmtBRL(c.pendValor)}</b><span className="ml-2 text-xs text-muted-foreground">{c.pendNotas} NF</span></td><td className="text-right whitespace-nowrap"><b>{fmtBRL(c.envSaldo)}</b><span className="ml-2 text-xs text-muted-foreground">{c.envNotas} NF</span></td><td className="text-right whitespace-nowrap"><b className="text-success-ink">{fmtBRL(c.pagValor)}</b><span className="ml-2 text-xs text-muted-foreground">{c.pagNotas} NF pagas</span></td><td className="text-right text-xs">{c.pendCalculo ? <span className="text-warning-tint-foreground">{c.pendCalculo} NF (não somadas)</span> : "—"}</td></tr>)}
      {!visibleCards.length && <tr><td colSpan={5} className="text-center text-muted-foreground py-6">{cards.length ? "Nenhum fornecedor corresponde aos filtros." : "Nenhuma nota entregue ou cobrança registrada ainda."}</td></tr>}
    </tbody></table></div> : <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {visibleCards.map((c) => <button key={c.key} type="button" onClick={() => setSupplier(c.key)} className="text-left bg-card border rounded-lg p-3 shadow-sm hover:shadow-md transition-shadow flex flex-col gap-2">
        <div className="text-base font-bold leading-tight line-clamp-2 min-h-[2.5rem]">{c.nome}</div>
        <div className="rounded border p-2"><div className="text-[10px] uppercase text-muted-foreground">Pendentes de envio</div><div className="flex justify-between"><span>{c.pendNotas} NF</span><b>{fmtBRL(c.pendValor)}</b></div>
          {c.pendCalculo > 0 && <div className="text-[11px] text-warning-tint-foreground">{c.pendCalculo} NF com cálculo pendente (não somadas)</div>}</div>
        <div className="rounded border p-2"><div className="text-[10px] uppercase text-muted-foreground">Enviadas para cobrança</div><div className="flex justify-between"><span>{c.envNotas} NF</span><b>{fmtBRL(c.envSaldo)}</b></div></div>
        <div className="rounded border p-2"><div className="text-[10px] uppercase text-muted-foreground">Pagas em {month.split("-").reverse().join("/")}</div><div className="flex justify-between"><span>{c.pagNotas} NF</span><b className="text-success-ink">{fmtBRL(c.pagValor)}</b></div></div>
      </button>)}
      {!visibleCards.length && <p className="text-sm text-muted-foreground col-span-full">{cards.length ? "Nenhum fornecedor corresponde aos filtros." : "Nenhuma nota entregue ou cobrança registrada ainda."}</p>}
    </div>}
  </div>;
}

type Data = NonNullable<ReturnType<typeof useFinanceData>["data"]>;

function DocCell({ nota, doc }: { nota: any; doc: any }) {
  const qc = useQueryClient();
  const [v, setV] = useState(doc?.numero ?? "");
  const tipo = doc?.tipo ?? suggestBillingDocument(nota.cidade, nota.uf);
  async function save() {
    if (v.trim() === (doc?.numero ?? "")) return;
    if (!v.trim()) { toast.error("Informe o número"); return; }
    const r = await supabase.from("documentos_cobranca_nota").upsert({ nota_id: nota.id, tipo, numero: v.trim() });
    if (r.error) toast.error(r.error.message); else { toast.success(`${BILLING_DOC_LABEL[tipo]} registrado`); qc.invalidateQueries({ queryKey: ["finance-billing"] }); qc.invalidateQueries({ queryKey: ["consulta-nota-extra", nota.id] }); }
  }
  return <div className="flex items-center gap-1"><span className="text-[10px] text-muted-foreground">{tipo === "cte" ? "CT-e" : "NFS-e"}</span><Input aria-label={`CT-e / NFS-e NF ${nota.numero}`} className="h-7 w-28" value={v} onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} /></div>;
}

type FuginiSentLine = { c: Cobranca; item: Item; row: (FinRow & { raw: any }) | undefined };

function FuginiSentTable({ cobs, rows, items, docs, pagamentos, busy, onPay, onReverse, onFile }: {
  cobs: Cobranca[]; rows: (FinRow & { raw: any })[]; items: Item[]; docs: Data["docs"]; pagamentos: any[]; busy: boolean;
  onPay: (c: Cobranca, saldo: number) => void; onReverse: (p: any) => void; onFile: (path: string) => void;
}) {
  const alias = useClientAliases();
  const [filters, setFilters] = useState<ColFilters>({});
  const [sort, setSort] = useState<ColSort>(null);
  const byFin = new Map(rows.map((r) => [r.id, r]));
  const lines: FuginiSentLine[] = cobs.flatMap((c) => items.filter((i) => i.cobranca_id === c.id && i.ativo).map((item) => ({ c, item, row: byFin.get(item.financeiro_id) })));
  const get: Getters<FuginiSentLine> = {
    nf: ({ row }) => String(row?.raw.notas_fiscais?.numero ?? ""),
    cliente: ({ row }) => { const n = row?.raw.notas_fiscais; return n ? alias(n.cliente, n.cnpj_destinatario) ?? "" : ""; },
    cidade: ({ row }) => { const n = row?.raw.notas_fiscais; return n ? `${n.cidade ?? ""}/${n.uf ?? ""}` : ""; },
    entrega: ({ row }) => d(row?.data_entrega),
    peso: ({ row }) => fmtNum(row?.raw.notas_fiscais?.peso, 2),
    valor: ({ row }) => fmtBRL(row?.raw.notas_fiscais?.valor),
    doc: ({ item }) => docs.get(item.nota_id)?.numero ?? "",
    frete: ({ row, item }) => fmtBRL(row?.valor_frete ?? item.valor),
    recebido: ({ c }) => fmtBRL(cobrancaSaldo(c, pagamentos).recebido),
    saldo: ({ c }) => fmtBRL(cobrancaSaldo(c, pagamentos).saldo),
  };
  const numeric: Record<string, (line: FuginiSentLine) => number> = {
    entrega: ({ row }) => Date.parse(row?.data_entrega ?? ""),
    peso: ({ row }) => Number(row?.raw.notas_fiscais?.peso ?? 0),
    valor: ({ row }) => Number(row?.raw.notas_fiscais?.valor ?? 0),
    frete: ({ row, item }) => Number(row?.valor_frete ?? item.valor ?? 0),
    recebido: ({ c }) => cobrancaSaldo(c, pagamentos).recebido,
    saldo: ({ c }) => cobrancaSaldo(c, pagamentos).saldo,
  };
  const visibleLines = sortRows(applyColumnFilters(lines, filters, get), sort, get, numeric);
  const th = (key: string, label: string, className = "") => <FilterTh key={key} label={label} colKey={key} options={() => cascadeOptions(lines, filters, get, key)} filters={filters} setFilters={setFilters} sort={sort} setSort={setSort} className={className} />;
  return <>
    <div className="mb-2 flex flex-wrap items-center justify-end gap-2">
      {(hasActiveFilters(filters) || sort) && <Button size="sm" variant="ghost" onClick={() => { setFilters({}); setSort(null); }}><X className="mr-1 h-4 w-4" />Limpar filtros</Button>}
      <span className="text-xs text-muted-foreground">{visibleLines.length} de {lines.length} nota(s)</span>
    </div>
    <div className="bg-card border rounded-md overflow-auto"><table className="table-erp min-w-max" aria-label="Cobranças enviadas da Fugini">
      <thead><tr>{th("nf", "NF")}{th("cliente", "Cliente")}{th("cidade", "Cidade / UF")}{th("entrega", "Entrega")}{th("peso", "Peso", "text-right")}{th("valor", "Valor NF", "text-right")}{th("doc", "CT-e / NFS-e")}{th("frete", "Frete", "text-right")}{th("recebido", "Recebido", "text-right")}{th("saldo", "Saldo", "text-right")}<th className="text-right">Pagamento</th></tr></thead>
      <tbody>{visibleLines.map(({ c, item, row }) => {
        const n = row?.raw.notas_fiscais;
        const s = cobrancaSaldo(c, pagamentos);
        const pays = pagamentos.filter((p) => p.cobranca_id === c.id);
        const doc = docs.get(item.nota_id);
        return <tr key={`${c.id}-${item.financeiro_id}`}>
          <td className="font-mono">{n ? <NotaLink id={n.id} numero={n.numero} /> : "—"}<div className="font-sans text-[10px] text-muted-foreground">Cobrança #{c.numero} · enviada em {d(c.enviada_em)}</div></td>
          <td title={n?.cliente}>{n ? alias(n.cliente, n.cnpj_destinatario) : "—"}</td><td>{n ? `${n.cidade}/${n.uf}` : "—"}</td><td>{d(row?.data_entrega)}</td>
          <td className="text-right">{fmtNum(n?.peso, 2)}</td><td className="text-right">{fmtBRL(n?.valor)}</td>
          <td>{n ? <DocCell nota={n} doc={doc} /> : doc?.numero ?? "—"}</td><td className="text-right">{fmtBRL(row?.valor_frete ?? item.valor)}</td>
          <td className="text-right text-success-ink">{fmtBRL(s.recebido)}</td><td className="text-right text-destructive-ink">{fmtBRL(s.saldo)}</td>
          <td><div className="flex flex-col items-end gap-1"><Button size="sm" disabled={busy} onClick={() => onPay(c, s.saldo)}>Dar baixa no pagamento</Button>
            {pays.length > 0 && <div className="w-full text-left text-[10px] text-muted-foreground">{pays.map((p) => <div key={p.id} className={p.estornado ? "line-through" : ""}>{d(p.data_pagamento)} · {fmtBRL(p.valor)}{p.comprovante_path && <button className="ml-1 underline" onClick={() => onFile(p.comprovante_path)}>comprovante</button>}{p.estornado ? ` · estornado` : <button className="ml-1 underline text-destructive-ink" onClick={() => onReverse(p)}>estornar</button>}</div>)}</div>}
          </div></td>
        </tr>;
      })}{!visibleLines.length && <tr><td colSpan={11} className="text-center text-muted-foreground py-6">{lines.length ? "Nenhuma nota corresponde aos filtros." : "Nenhuma cobrança aguardando pagamento."}</td></tr>}</tbody>
    </table></div>
  </>;
}

function SupplierArea({ supplierKeyValue, nome, rows, data, back }: { supplierKeyValue: string; nome: string; rows: (FinRow & { raw: any })[]; data: Data; back: () => void }) {
  const qc = useQueryClient();
  const alias = useClientAliases();
  const lopesPrint = usePrintColumns("financeiro-lopes", LOPES_PRINT_COLUMNS);
  const farLinharesPrint = usePrintColumns("financeiro-far-linhares", FAR_LINHARES_PRINT_COLUMNS);
  const [tab, setTab] = useState<"pendente" | "enviada" | "paga" | "descarga">("pendente");
  const [sel, setSel] = useState<string[]>([]);
  const [f, setF] = useState({ de: "", ate: "", busca: "" });
  const [send, setSend] = useState(false);
  const [sendDate, setSendDate] = useState(today());
  const [sendObs, setSendObs] = useState("");
  const [sendTitle, setSendTitle] = useState("");
  const [sendBoleto, setSendBoleto] = useState("");
  const [sendDue, setSendDue] = useState("");
  const [sendDocs, setSendDocs] = useState({ teresina: "", outras: "" });
  const [sendExtras, setSendExtras] = useState({ carrada: 0, descarga: 0 });
  const [sendTable, setSendTable] = useState<{ qty: CaruplastQty; total: number }>({ qty: CARUPLAST_EMPTY, total: 0 });
  const [pay, setPay] = useState<any>(null);
  const [undo, setUndo] = useState<any>(null);
  const [reverse, setReverse] = useState<any>(null);
  const [cf, setCf] = useState<ColFilters>({});
  const [sort, setSort] = useState<ColSort>(null);
  const [memory, setMemory] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [pf, setPf] = useState({ de: "", ate: "", nf: "", doc: "", id: "" });
  const cobById = new Map(data.cobrancas.map((c: any) => [c.id, c]));
  const itemByFin = new Map((data.items as Item[]).filter((i) => i.ativo).map((i) => [i.financeiro_id, i]));
  const mine = rows.filter((r) => supplierKey(r) === supplierKeyValue);
  const supplierCnpj = mine[0]?.raw.fornecedores?.cnpj ?? mine[0]?.raw.notas_fiscais?.cnpj_emissor;
  const layout = billingLayout(supplierCnpj);
  const isFugini = isFuginiSupplier(supplierCnpj);
  const perDocument = isPiracanjuba(supplierCnpj);
  const isItalac = isItalacSupplier(supplierCnpj);
  const isPaqueta = isPaquetaSupplier(supplierCnpj);
  const isLopes = isLopesSupplier(supplierCnpj);
  const isNorsal = (supplierCnpj ?? "").replace(/\D/g, "") === "08249021001129";
  const isUrbanoSaoGabriel = isUrbanoSaoGabrielSupplier(supplierCnpj);
  const isUrbanoFormosa = isUrbanoFormosaSupplier(supplierCnpj);
  const isFarLinhares = isFarLinharesSupplier(supplierCnpj);
  const isRancheiro = isRancheiroSupplier(mine.find((r) => r.raw.fornecedores)?.raw.fornecedores?.area_operacional);
  const withBoleto = isPaqueta || isLopes || isUrbanoFormosa || isFarLinhares || isRancheiro;
  const isSemalo = isSemaloSupplier(supplierCnpj);
  const isBanzeiro = isBanzeiroSupplier(supplierCnpj);
  const isItambe = isItambeSupplier(supplierCnpj);
  const hideDoc = isPaqueta || isFarLinhares || isBanzeiro;
  /** Semalo types one NFS-e and one CT-e when sending, so the per-note column is not shown. */
  const hideDocCol = hideDoc || isSemalo;
  const hideServices = isPaqueta || isFarLinhares || isSemalo || isFugini;
  const withServiceTotal = isLopes || isNorsal || isUrbanoSaoGabriel || isUrbanoFormosa;
  const amounts = (r: FinRow & { raw: any }) => lopesAmounts(r.raw.notas_fiscais?.id, r.calculado ? r.valor_frete : null, data.services.manual, data.services.recibos);
  const forn = mine.find((r) => r.raw.fornecedores)?.raw.fornecedores;
  const num = (v: unknown) => (v == null ? null : Number(v));
  const stageOf = (r: FinRow) => { const it = itemByFin.get(r.id); return financeStage(r, it, it ? cobById.get(it.cobranca_id) : undefined); };
  const pend = mine.filter((r) => { const it = itemByFin.get(r.id); return financeStage(r, it, it ? cobById.get(it.cobranca_id) : undefined) === "pendente"; })
    .filter((r) => inPeriod(r.data_entrega, f.de, f.ate) || (!f.de && !f.ate))
    .filter((r) => !f.busca || `${r.raw.notas_fiscais?.numero} ${alias(r.raw.notas_fiscais?.cliente, r.raw.notas_fiscais?.cnpj_destinatario)} ${r.raw.notas_fiscais?.cidade} ${r.raw.notas_fiscais?.romaneio?.numero ? `romaneio ${r.raw.notas_fiscais.romaneio.numero}` : ""}`.toLowerCase().includes(f.busca.toLowerCase()))
    .sort((a, b) => String(a.raw.notas_fiscais?.romaneio?.numero ?? "").localeCompare(String(b.raw.notas_fiscais?.romaneio?.numero ?? ""), "pt-BR", { numeric: true }));
  const cobs = (data.cobrancas as Cobranca[]).filter((c) => supplierKey(c) === supplierKeyValue);
  const awaitingAutomatic = isFugini ? mine.filter((r) => stageOf(r) === "enviada" && !itemByFin.has(r.id)) : [];
  const sentLines = perDocument ? sentDocuments(cobs, data.items as SentItem[], data.pagamentos as Pagamento[], data.allocations as PaymentAllocation[]) : [];
  const notesOf = (cid: string) => (data.items as Item[]).filter((i) => i.cobranca_id === cid && i.ativo).map((i) => { const fr = data.fin.find((x) => x.id === i.financeiro_id); return { id: i.nota_id, numero: fr?.notas_fiscais?.numero ?? "?" }; });
  const romaneiosOf = (cid: string) => joinDistinct((data.items as Item[]).filter((i) => i.cobranca_id === cid && i.ativo).map((i) => data.fin.find((x) => x.id === i.financeiro_id)?.notas_fiscais?.romaneio?.numero), ", ");
  const docsOf = (cid: string) => (data.items as Item[]).filter((i) => i.cobranca_id === cid && i.ativo).map((i) => data.docs.get(i.nota_id)?.numero).filter(Boolean) as string[];
  const get: Getters<FinRow & { raw: any }> = {
    nf: (r) => String(r.raw.notas_fiscais?.numero ?? ""),
    cliente: (r) => alias(r.raw.notas_fiscais?.cliente, r.raw.notas_fiscais?.cnpj_destinatario) ?? "",
    cidade: (r) => `${r.raw.notas_fiscais?.cidade ?? ""}/${r.raw.notas_fiscais?.uf ?? ""}`,
    entrega: (r) => d(r.data_entrega),
    doc: (r) => data.docs.get(r.raw.notas_fiscais?.id)?.numero ?? "",
  };
  const list = sortRows(applyColumnFilters(pend, cf, get), sort, get, { entrega: (r) => Date.parse(r.data_entrega || "1970-01-01") });
  const th = (key: string, label: string) => <FilterTh label={label} colKey={key} options={() => cascadeOptions(pend, cf, get, key)} filters={cf} setFilters={setCf} sort={sort} setSort={setSort} />;
  const selRows = isPaqueta || withServiceTotal || isFarLinhares || isBanzeiro || isItambe || isRancheiro ? mine.filter((r) => sel.includes(r.id) && stageOf(r) === "pendente") : pend.filter((r) => sel.includes(r.id));
  const selTotal = selRows.reduce((s, r) => s + (isBanzeiro ? banzeiroAmounts(r.raw.notas_fiscais?.id, r.calculado ? r.valor_frete : null, data.services.manual, data.services.recibos).total ?? 0 : withServiceTotal ? amounts(r).total ?? 0 : r.valor_frete), 0);
  const selPending = selRows.some((r) => !r.calculado);
  function printLopes() {
    if (!selRows.length || selPending) return;
    const ok = openLopesSheet(nome, selRows.map((r) => {
      const n = r.raw.notas_fiscais;
      const a = amounts(r);
      return { nf: String(n.numero), cliente: alias(n.cliente, n.cnpj_destinatario) ?? "", cidade: `${n.cidade ?? ""}/${n.uf ?? ""}`, entrega: d(r.data_entrega), peso: Number(n.peso ?? 0), valorNf: Number(n.valor ?? 0), doc: data.docs.get(n.id)?.numero ?? "", frete: a.frete ?? 0, descarga: a.descarga, diaria: a.diaria, total: a.total ?? 0 };
    }), lopesPrint.selected);
    if (!ok) toast.error("Permita pop-ups para imprimir a folha");
  }
  function printFarLinhares() {
    if (!selRows.length || selPending) return;
    const ok = openFarLinharesSheet(nome, selRows.map((r) => {
      const n = r.raw.notas_fiscais;
      const valorNf = Number(n.valor ?? 0);
      return { nf: String(n.numero), cliente: alias(n.cliente, n.cnpj_destinatario) ?? "", cidade: `${n.cidade ?? ""}/${n.uf ?? ""}`, entrega: d(r.data_entrega), peso: Number(n.peso ?? 0), valorNf, percentual: farLinharesPercent(valorNf, r.valor_frete, r.raw.calculos_frete?.memoria, r.raw.valor_manual), frete: r.valor_frete };
    }), farLinharesPrint.selected);
    if (!ok) toast.error("Permita pop-ups para imprimir a folha");
  }
  const place = (r: FinRow & { raw: any }) => ({ cidade: r.raw.notas_fiscais?.cidade, uf: r.raw.notas_fiscais?.uf });
  const selSections = isSemalo ? semaloSections(selRows, place) : [];
  function exportSemaloExcel() {
    if (!selRows.length || selPending) return;
    const cells = semaloSheet(selRows.map((r) => { const n = r.raw.notas_fiscais; return { nf: String(n?.numero ?? ""), cliente: alias(n?.cliente, n?.cnpj_destinatario) ?? "", cidade: String(n?.cidade ?? ""), uf: String(n?.uf ?? ""), entrega: d(r.data_entrega), peso: Number(n?.peso ?? 0), valorNf: Number(n?.valor ?? 0), frete: r.valor_frete }; }));
    const ws = XLSX.utils.aoa_to_sheet(cells);
    cells.forEach((row, r) => { for (const c of [4, 5, 6]) { const cell = ws[XLSX.utils.encode_cell({ c, r })]; if (cell?.t === "n") cell.z = "#,##0.00"; } void row; });
    ws["!cols"] = [{ wch: 22 }, { wch: 36 }, { wch: 24 }, { wch: 12 }, { wch: 14 }, { wch: 16 }, { wch: 16 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Semalo");
    const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    downloadBlob(new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `financeiro-${nome.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${today()}.xlsx`);
  }
  /** Registers the typed NFS-e (Teresina) and CT-e (other cities) on the selected notes before the charge is sent. */
  async function saveSemaloDocs() {
    const values = selSections.flatMap((s) => { const numero = sendDocs[s.key].trim(); return numero ? s.rows.map((r) => ({ nota_id: r.raw.notas_fiscais.id as string, tipo: s.key === "teresina" ? "nfse" : "cte", numero })) : []; });
    if (!values.length) return true;
    const r = await supabase.from("documentos_cobranca_nota").upsert(values);
    if (r.error) { toast.error(r.error.message); return false; }
    return true;
  }
  function exportItalacExcel() {
    const exportRows = buildItalacExcelRows(list, sel, {
      id: (r) => r.id,
      nf: (r) => String(r.raw.notas_fiscais?.numero ?? ""),
      cliente: (r) => alias(r.raw.notas_fiscais?.cliente, r.raw.notas_fiscais?.cnpj_destinatario) ?? "",
      cidadeUf: (r) => `${r.raw.notas_fiscais?.cidade ?? ""}/${r.raw.notas_fiscais?.uf ?? ""}`,
      entrega: (r) => d(r.data_entrega),
      peso: (r) => Number(r.raw.notas_fiscais?.peso ?? 0),
      valorNf: (r) => Number(r.raw.notas_fiscais?.valor ?? 0),
      doc: (r) => data.docs.get(r.raw.notas_fiscais?.id)?.numero ?? "",
      calculado: (r) => r.calculado,
      frete: (r) => r.valor_frete,
    });
    if (!exportRows.length) return;
    const ws = XLSX.utils.json_to_sheet(exportRows);
    const numericCols = [4, 5, 7];
    for (const c of numericCols) {
      exportRows.forEach((_, row) => {
        const cell = ws[XLSX.utils.encode_cell({ c, r: row + 1 })];
        if (cell?.t === "n") cell.z = "#,##0.00";
      });
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Italac");
    const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    downloadBlob(new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `financeiro-italac-${today()}.xlsx`);
  }
  function exportPaquetaExcel() {
    const exportRows = buildPaquetaExcelRows(selRows, sel, {
      id: (r) => r.id,
      nf: (r) => String(r.raw.notas_fiscais?.numero ?? ""),
      cliente: (r) => alias(r.raw.notas_fiscais?.cliente, r.raw.notas_fiscais?.cnpj_destinatario) ?? "",
      cidade: (r) => String(r.raw.notas_fiscais?.cidade ?? ""),
      peso: (r) => Number(r.raw.notas_fiscais?.peso ?? 0),
      valorNf: (r) => Number(r.raw.notas_fiscais?.valor ?? 0),
      frete: (r) => r.valor_frete,
    });
    if (!exportRows.length || selPending) return;
    const totals = paquetaExcelTotals(exportRows);
    const headers = ["Nota fiscal", "Cliente", "Cidade", "Peso", "Valor da nota", "Valor do frete"];
    const ws = XLSX.utils.aoa_to_sheet([headers, ...exportRows.map((r) => headers.map((h) => r[h as keyof typeof r])), ["TOTAL", "", "", 0, 0, 0]]);
    const totalRow = exportRows.length + 2;
    for (let row = 2; row <= totalRow; row++) {
      for (const col of [3, 4, 5]) {
        const address = XLSX.utils.encode_cell({ c: col, r: row - 1 });
        const cell = ws[address];
        if (cell) cell.z = "#,##0.00";
      }
    }
    const formulas = [totals.peso, totals.valorNf, totals.frete];
    for (const [index, col] of [3, 4, 5].entries()) {
      const letter = XLSX.utils.encode_col(col);
      ws[`${letter}${totalRow}`] = { t: "n", f: `SUM(${letter}2:${letter}${totalRow - 1})`, v: formulas[index] ?? 0, z: "#,##0.00" };
    }
    ws["!cols"] = [{ wch: 16 }, { wch: 36 }, { wch: 24 }, { wch: 16 }, { wch: 18 }, { wch: 18 }];
    ws["!autofilter"] = { ref: `A1:F${totalRow - 1}` };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Paquetá");
    const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    downloadBlob(new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `financeiro-paqueta-${today()}.xlsx`);
  }
  const refresh = () => qc.invalidateQueries({ queryKey: ["finance-billing"] });
  async function rpc(fn: () => PromiseLike<{ error: any }>, ok: string) { setBusy(true); const r = await fn(); setBusy(false); if (r.error) { toast.error(r.error.message); return false; } toast.success(ok); refresh(); return true; }
  async function openFile(path: string) { const s = await supabase.storage.from("ocorrencias").createSignedUrl(path, 600); if (s.data) window.open(s.data.signedUrl, "_blank"); else toast.error("Não foi possível abrir o comprovante"); }
  const paid = cobs.filter((c) => c.situacao === "paga").filter((c) => inPeriod(c.paga_em, pf.de, pf.ate) || (!pf.de && !pf.ate))
    .filter((c) => !pf.id || String(c.numero) === pf.id.replace(/\D/g, ""))
    .filter((c) => !pf.nf || notesOf(c.id).some((n) => String(n.numero).includes(pf.nf)))
    .filter((c) => !pf.doc || docsOf(c.id).some((x) => x.includes(pf.doc)));
  const TabBtn = ({ k, label, n }: { k: typeof tab; label: string; n: number }) => <Button size="sm" variant={tab === k ? "default" : "outline"} onClick={() => setTab(k)}>{label} ({n})</Button>;
  return <div>
    <button className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 mb-2" onClick={back}><ArrowLeft className="h-3 w-3" />Todos os fornecedores</button>
    <PageHeader title={nome} subtitle={isFugini ? "Recebimento → Pendentes de envio · Baixa confirmada → Enviadas para cobrança" : "Cobranças de frete do fornecedor"} />
    <div className="flex flex-wrap gap-2 mb-3">
      <TabBtn k="pendente" label="1. Pendentes de envio" n={mine.filter((r) => { const it = itemByFin.get(r.id); return financeStage(r, it, it ? cobById.get(it.cobranca_id) : undefined) === "pendente"; }).length} />
      <TabBtn k="enviada" label="2. Enviadas para cobrança" n={perDocument ? sentLines.filter((l) => l.cobranca.situacao === "enviada" && l.saldo > 0).length : cobs.filter((c) => c.situacao === "enviada").length + awaitingAutomatic.length} />
      <TabBtn k="paga" label="3. Pagas" n={perDocument ? sentLines.filter((l) => l.saldo <= 0).length : cobs.filter((c) => c.situacao === "paga").length} />
      {isItambe && <TabBtn k="descarga" label="Descargas cobradas por fora" n={itambeReceipts(mine.map((r) => r.raw.notas_fiscais?.id), data.services.recibos).filter((r) => r.situacao === "nao_cobrado").length} />}
    </div>
    {tab === "pendente" && isBanzeiro && <BanzeiroPending rows={pend} price={num(forn?.valor_volume)} services={data.services} supplier={{ nome, cnpj: forn?.cnpj ?? supplierCnpj ?? null, endereco: forn?.endereco ?? null, contatos: forn?.contatos ?? null, cidade: forn?.cidade ?? null, uf: forn?.uf ?? null }} sel={sel} setSel={setSel} busy={busy} onSend={() => setSend(true)} />}
    {tab === "pendente" && isItambe && <ItambePending rows={mine.filter((r) => stageOf(r) === "pendente")} docs={data.docs} services={data.services} sel={sel} setSel={setSel} busy={busy} onSend={() => setSend(true)} onMemory={setMemory} />}
    {tab === "descarga" && isItambe && <ItambeUnloading rows={mine} recibos={data.services.recibos} />}
    {tab === "pendente" && isRancheiro && <RancheiroPending rows={mine} stageOf={stageOf} sel={sel} setSel={setSel} busy={busy} onSend={() => setSend(true)} onMemory={setMemory} />}
    {tab === "pendente" && layout === "piracanjuba" && <PiracanjubaPending rows={mine} stageOf={stageOf} docs={data.docs} dff={data.dff} cnpj={supplierCnpj} sel={sel} setSel={setSel} busy={busy} onSend={() => setSend(true)} onMemory={setMemory} />}
    {tab === "pendente" && layout === "pallet" && <PalletPending rows={mine} stageOf={stageOf} pallets={data.pallets} services={data.services} supplier={{ id: mine.find((r) => r.fornecedor_id)?.fornecedor_id ?? null, nome, cnpj: forn?.cnpj ?? supplierCnpj ?? null, endereco: forn?.endereco ?? null, contatos: forn?.contatos ?? null, cidade: forn?.cidade ?? null, uf: forn?.uf ?? null, valor_pallet: num(forn?.valor_pallet), valor_carrada: num(forn?.valor_carrada) }} sel={sel} setSel={setSel} busy={busy} onSend={(x) => { setSendExtras(x); setSend(true); }} />}
    {tab === "pendente" && layout === "tabela" && <CaruplastPending rows={mine} stageOf={stageOf} nome={nome} sel={sel} setSel={setSel} busy={busy} onSend={(x) => { setSendTable(x); setSend(true); }} />}
    {isFugini && <p className="text-xs text-muted-foreground mb-3">As notas recebidas aguardam a baixa da entrega. Após a confirmação pelo escritório, entram automaticamente em Enviadas para cobrança, sem marcar envio manualmente.</p>}
    {tab === "pendente" && layout === "padrao" && !isBanzeiro && !isItambe && !isRancheiro && <>
      <div className="flex flex-wrap gap-2 items-end mb-2">
        <div><Label className="text-[11px]">Entrega de</Label><Input aria-label="Entrega de" type="date" className="h-9" value={f.de} onChange={(e) => setF({ ...f, de: e.target.value })} /></div>
        <div><Label className="text-[11px]">Entrega até</Label><Input aria-label="Entrega até" type="date" className="h-9" value={f.ate} onChange={(e) => setF({ ...f, ate: e.target.value })} /></div>
        <Input aria-label="Buscar NF, cliente, cidade ou romaneio" className="h-9 w-72" placeholder="Buscar NF, cliente, cidade ou romaneio" value={f.busca} onChange={(e) => setF({ ...f, busca: e.target.value })} />
        {(hasActiveFilters(cf) || sort) && <Button size="sm" variant="ghost" onClick={() => { setCf({}); setSort(null); }}><X className="mr-1 h-4 w-4" />Limpar filtros</Button>}
        {!isFugini && <div className="ml-auto text-sm">{sel.length} selecionada(s) · <b>{fmtBRL(selTotal)}</b>{selPending && <span className="text-warning-tint-foreground"> · há cálculo pendente</span>}</div>}
        {isItalac && <Button variant="outline" disabled={!list.length} onClick={exportItalacExcel}><FileDown className="h-4 w-4 mr-1" />Exportar Excel</Button>}
        {isPaqueta && <Button variant="outline" disabled={!sel.length || selPending} title={selPending ? "Há nota selecionada com cálculo de frete pendente" : "Exportar somente as notas selecionadas"} onClick={exportPaquetaExcel}><FileDown className="h-4 w-4 mr-1" />Exportar Excel</Button>}
        {isSemalo && selRows.length > 0 && <Button variant="outline" disabled={selPending} title={selPending ? "Há nota selecionada com cálculo de frete pendente" : "Exportar somente as notas selecionadas, Teresina separada das demais cidades"} onClick={exportSemaloExcel}><FileDown className="h-4 w-4 mr-1" />Exportar Excel</Button>}
        {isLopes && selRows.length > 0 && <Button variant="outline" disabled={selPending || busy} onClick={() => lopesPrint.ask(printLopes)}><Printer className="h-4 w-4 mr-1" />Imprimir folha</Button>}
        {isFarLinhares && selRows.length > 0 && <Button variant="outline" disabled={selPending || busy} onClick={() => farLinharesPrint.ask(printFarLinhares)}><Printer className="h-4 w-4 mr-1" />Imprimir folha</Button>}
        {!isFugini && <Button disabled={!sel.length || selPending || busy} onClick={() => setSend(true)}>Marcar como enviada</Button>}
      </div>
      <div className="bg-card border rounded-md overflow-auto"><table className="table-erp min-w-max">
        <thead><tr>{!isFugini && <th><Checkbox aria-label="Selecionar todas" checked={list.length > 0 && list.every((r) => sel.includes(r.id))} onCheckedChange={(v) => setSel(v === true ? [...new Set([...sel, ...list.map((r) => r.id)])] : sel.filter((id) => !list.some((r) => r.id === id)))} /></th>}{th("nf", "NF")}{th("cliente", "Cliente")}{th("cidade", "Cidade / UF")}{th("entrega", "Entrega")}<th className="text-right">Peso</th><th className="text-right">Valor NF</th>{!hideDocCol && th("doc", "CT-e / NFS-e")}{!withServiceTotal && <th className="text-right">Frete</th>}{!hideServices && <><th className="text-right">Descarga</th><th className="text-right">Diária</th></>}{withServiceTotal && <th className="text-right">Frete total</th>}</tr></thead>
        <tbody>{(isSemalo ? semaloSections(list, place) : [{ key: "", label: "", rows: list }]).flatMap((s) => [s.label ? <tr key={s.key} className="bg-muted">
          <td><Checkbox aria-label={`Selecionar as notas de ${s.label}`} checked={s.rows.every((r) => sel.includes(r.id))} onCheckedChange={(v) => setSel(v === true ? [...new Set([...sel, ...s.rows.map((r) => r.id)])] : sel.filter((id) => !s.rows.some((r) => r.id === id)))} /></td>
          <td colSpan={7} className="font-semibold">{s.label} <span className="font-normal text-muted-foreground">· {s.rows.length} nota(s) · {fmtBRL(s.rows.reduce((t, r) => t + (r.calculado ? r.valor_frete : 0), 0))}</span></td>
        </tr> : null, ...s.rows.map((r) => { const n = r.raw.notas_fiscais;
          const freightCell = <td className="text-right">{r.calculado ? r.raw.valor_manual != null ? <EditableFreight items={[{ id: n.id, numero: n.numero, finance: r.raw }]}>{fmtBRL(r.valor_frete)}</EditableFreight> : <button className="underline decoration-dotted" onClick={() => setMemory(r.raw.calculos_frete?.memoria)}>{fmtBRL(r.valor_frete)}</button> : <span className="text-warning-tint-foreground font-semibold">Cálculo pendente</span>}</td>;
          return <tr key={r.id}>
          {!isFugini && <td><Checkbox aria-label={`Selecionar NF ${n?.numero}`}  checked={sel.includes(r.id)} onCheckedChange={(v) => setSel((s) => v === true ? [...s, r.id] : s.filter((x) => x !== r.id))} /></td>}
          <td className="font-mono"><NotaLink id={n?.id} numero={n?.numero} />{n?.romaneio?.numero && <div className="font-sans text-[10px] text-muted-foreground">Romaneio {n.romaneio.numero}</div>}</td><td title={n?.cliente}>{alias(n?.cliente, n?.cnpj_destinatario)}</td><td>{n?.cidade}/{n?.uf}</td><td>{d(r.data_entrega)}</td>
          <td className="text-right">{fmtNum(n?.peso, 2)}{Number(r.raw.calculos_frete?.memoria?.peso_devolvido) > 0 && <div className="text-[10px] text-muted-foreground" title="Peso original − peso devolvido">líq. {fmtNum(Number(r.raw.calculos_frete.memoria.peso_liquido), 2)} (dev. {fmtNum(Number(r.raw.calculos_frete.memoria.peso_devolvido), 2)})</div>}</td><td className="text-right">{fmtBRL(n?.valor)}</td>
          {!hideDocCol && <td><DocCell nota={n} doc={data.docs.get(n?.id)} /></td>}
          {!withServiceTotal && freightCell}
          {!hideServices && <ServiceCells notas={[{ id: n?.id, numero: String(n?.numero ?? "") }]} services={withServiceTotal ? { manual: data.services.manual, recibos: lopesReceipts(n.id, data.services.recibos) } : data.services} />}
          {withServiceTotal && <td className="text-right" title={isNorsal ? "Frete original + descarga + diária. Serviços não alteram a base do imposto do frete." : "Frete base + descarga + diária"}>{r.calculado ? <><b>{fmtBRL(amounts(r).total)}</b><div className="text-[10px] text-muted-foreground">{isNorsal ? "Frete original: " : "Base: "}{r.raw.valor_manual != null ? <EditableFreight items={[{ id: n.id, numero: n.numero, finance: r.raw }]}>{fmtBRL(r.valor_frete)}</EditableFreight> : <button className="underline decoration-dotted" onClick={() => setMemory(r.raw.calculos_frete?.memoria)}>{fmtBRL(r.valor_frete)}</button>}</div></> : <span className="text-warning-tint-foreground font-semibold">Cálculo pendente</span>}</td>}
        </tr>; })])}
          {!list.length && <tr><td colSpan={hideDocCol ? 8 : 11} className="text-center text-muted-foreground py-6">Nenhuma nota pendente de envio.</td></tr>}</tbody>
      </table></div>
    </>}
    {perDocument && tab !== "pendente" && <PiracanjubaSent key={tab} lines={sentLines} rows={mine} dff={data.dff} paid={tab === "paga"} onReverse={(p) => setReverse({ p, motivo: "" })} onUndo={(c) => setUndo({ c, motivo: "" })} onFile={openFile} />}
    {tab === "enviada" && awaitingAutomatic.length > 0 && <div className="bg-card border rounded-md overflow-auto mb-3"><table className="table-erp" aria-label="Fugini aguardando cálculo para cobrança"><thead><tr><th>NF</th><th>Cliente</th><th>Cidade / UF</th><th>Entrega</th><th>Situação</th></tr></thead><tbody>{awaitingAutomatic.map((r) => { const n = r.raw.notas_fiscais; return <tr key={r.id}><td><NotaLink id={n.id} numero={n.numero} /></td><td>{alias(n.cliente, n.cnpj_destinatario)}</td><td>{n.cidade}/{n.uf}</td><td>{d(r.data_entrega)}</td><td className="text-warning-tint-foreground">{r.calculado ? "Aguardando conferência para gerar cobrança" : "Cálculo pendente — cobrança automática após calcular"}</td></tr>; })}</tbody></table></div>}
    {tab === "enviada" && isFugini && cobs.some((c) => c.situacao === "enviada") && <FuginiSentTable cobs={cobs.filter((c) => c.situacao === "enviada")} rows={mine} items={data.items as Item[]} docs={data.docs} pagamentos={data.pagamentos as any[]} busy={busy} onPay={(c, saldo) => setPay({ c, data: today(), valor: String(saldo), obs: "", file: null })} onReverse={(p) => setReverse({ p, motivo: "" })} onFile={openFile} />}
    {tab === "enviada" && isFugini && !awaitingAutomatic.length && !cobs.some((c) => c.situacao === "enviada") && <p className="text-sm text-muted-foreground">Nenhuma cobrança aguardando pagamento.</p>}
    {tab === "enviada" && !perDocument && !isFugini && <div className="space-y-2">{cobs.filter((c) => c.situacao === "enviada").map((c) => { const s = cobrancaSaldo(c, data.pagamentos as Pagamento[]); const pays = (data.pagamentos as any[]).filter((p) => p.cobranca_id === c.id); return <div key={c.id} className="bg-card border rounded-md p-3 text-sm">
      <div className="flex flex-wrap gap-x-6 gap-y-1 items-center"><b>Cobrança #{c.numero}</b>{isPaqueta && <span>Título: <b>{c.titulo || "—"}</b></span>}{withBoleto && <><span>Boleto: <b>{c.boleto_numero || "—"}</b></span><span>Vencimento: <b>{d(c.boleto_vencimento)}</b></span></>}<span>Enviada em {d(c.enviada_em)}</span><span>Original: <b>{fmtBRL(c.valor_total)}</b></span><span>Recebido: <b className="text-success-ink">{fmtBRL(s.recebido)}</b></span><span>Saldo: <b className="text-destructive-ink">{fmtBRL(s.saldo)}</b></span>
        <span className="ml-auto flex gap-1"><Button size="sm" onClick={() => setPay({ c, data: today(), valor: String(s.saldo), obs: "", file: null })}>Dar baixa no pagamento</Button>{layout === "tabela" && <CaruplastReprint cobranca={c} items={data.items as Item[]} fin={data.fin} nome={nome} />}{!isFugini && !pays.some((p) => !p.estornado) && <Button size="sm" variant="outline" onClick={() => setUndo({ c, motivo: "" })}>Desfazer envio</Button>}</span></div>
      <div className="mt-1">{isRancheiro && <>Romaneios: <b>{romaneiosOf(c.id) || "—"}</b> · </>}Notas: <NotaLinks notas={notesOf(c.id)} />{!hideDoc && docsOf(c.id).length > 0 && <span className="text-muted-foreground"> · CT-e/NFS-e: {docsOf(c.id).join(", ")}</span>}</div>
      {Array.isArray((c as any).extras) && (c as any).extras.length > 0 && <div className="text-xs">{layout === "tabela" ? `Descarga no depósito ${fmtBRL((data.items as Item[]).filter((i) => i.cobranca_id === c.id && i.ativo).reduce((t, i) => t + Number(i.valor), 0))} · ` : "Além do frete das notas: "}{(c as any).extras.map((x: any) => `${x.descricao} ${fmtBRL(Number(x.valor))}`).join(" · ")}</div>}
      {(c as any).observacao && <div className="text-xs text-muted-foreground">Obs.: {(c as any).observacao}</div>}
      {pays.length > 0 && <ul className="mt-1 text-xs">{pays.map((p) => <li key={p.id} className={p.estornado ? "line-through text-muted-foreground" : ""}>{d(p.data_pagamento)} · {fmtBRL(p.valor)} · {p.registrado_por_nome ?? ""}{p.observacao ? ` · ${p.observacao}` : ""}{p.comprovante_path && <button className="ml-1 underline" onClick={() => openFile(p.comprovante_path)}>comprovante</button>}{p.estornado ? ` (estornado: ${p.estorno_motivo})` : <button className="ml-2 underline text-destructive-ink" onClick={() => setReverse({ p, motivo: "" })}>estornar</button>}</li>)}</ul>}
    </div>; })}{!awaitingAutomatic.length && !cobs.some((c) => c.situacao === "enviada") && <p className="text-sm text-muted-foreground">Nenhuma cobrança aguardando pagamento.</p>}</div>}
    {tab === "paga" && !perDocument && <>
      <div className="flex flex-wrap gap-2 items-end mb-2">
        <div><Label className="text-[11px]">Mês</Label><Input aria-label="Mês do pagamento" type="month" className="h-9 w-40" onChange={(e) => { if (!e.target.value) { setPf({ ...pf, de: "", ate: "" }); return; } const r = monthRange(e.target.value); setPf({ ...pf, de: r.from, ate: r.to }); }} /></div>
        <div><Label className="text-[11px]">Ano</Label><Input aria-label="Ano do pagamento" type="number" className="h-9 w-24" placeholder="2026" onChange={(e) => { const y = e.target.value; setPf({ ...pf, de: y.length === 4 ? `${y}-01-01` : "", ate: y.length === 4 ? `${y}-12-31` : "" }); }} /></div>
        <div><Label className="text-[11px]">Pago de</Label><Input aria-label="Pago de" type="date" className="h-9" value={pf.de} onChange={(e) => setPf({ ...pf, de: e.target.value })} /></div>
        <div><Label className="text-[11px]">Pago até</Label><Input aria-label="Pago até" type="date" className="h-9" value={pf.ate} onChange={(e) => setPf({ ...pf, ate: e.target.value })} /></div>
        <Input aria-label="Filtrar por NF" className="h-9 w-28" placeholder="Nº NF" value={pf.nf} onChange={(e) => setPf({ ...pf, nf: e.target.value })} />
        {!hideDoc && <Input aria-label="Filtrar por CT-e / NFS-e" className="h-9 w-32" placeholder="CT-e / NFS-e" value={pf.doc} onChange={(e) => setPf({ ...pf, doc: e.target.value })} />}
        <Input aria-label="Filtrar por cobrança" className="h-9 w-28" placeholder="Cobrança #" value={pf.id} onChange={(e) => setPf({ ...pf, id: e.target.value })} />
      </div>
      <div className="bg-card border rounded-md overflow-auto"><table className="table-erp min-w-max"><thead><tr><th>Cobrança</th><th>Notas</th><th>Envio</th><th>Pagamento</th><th className="text-right">Cobrado</th><th className="text-right">Recebido</th><th>Comprovantes / histórico</th></tr></thead><tbody>
        {paid.map((c) => { const pays = (data.pagamentos as any[]).filter((p) => p.cobranca_id === c.id); return <tr key={c.id}><td>#{c.numero}</td><td className="font-mono"><NotaLinks notas={notesOf(c.id)} /></td><td>{d(c.enviada_em)}</td><td>{d(c.paga_em)}</td><td className="text-right">{fmtBRL(c.valor_total)}</td><td className="text-right">{fmtBRL(cobrancaSaldo(c, data.pagamentos as Pagamento[]).recebido)}</td>
          <td className="text-xs">{pays.map((p) => <div key={p.id} className={p.estornado ? "line-through text-muted-foreground" : ""}>{d(p.data_pagamento)} · {fmtBRL(p.valor)}{p.comprovante_path && <button className="ml-1 underline" onClick={() => openFile(p.comprovante_path)}>comprovante</button>}{!p.estornado && <button className="ml-2 underline text-destructive-ink" onClick={() => setReverse({ p, motivo: "" })}>corrigir (estornar)</button>}</div>)}</td></tr>; })}
        {!paid.length && <tr><td colSpan={7} className="text-center text-muted-foreground py-6">Nenhuma cobrança paga neste filtro.</td></tr>}
      </tbody></table></div>
    </>}
    <PrintColumnsDialog cols={lopesPrint} />
    <PrintColumnsDialog cols={farLinharesPrint} />
    <Dialog open={send} onOpenChange={(o) => !busy && setSend(o)}><DialogContent className="max-w-md"><DialogHeader><DialogTitle>Marcar cobrança como enviada</DialogTitle></DialogHeader>
      <p className="text-sm">{isRancheiro && `${new Set(selRows.map((r) => r.raw.notas_fiscais?.romaneio_id ?? r.id)).size} romaneio(s) · `}{sel.length} nota(s) · <b>{fmtBRL(layout === "tabela" ? sendTable.total : selTotal + (layout === "pallet" ? sendExtras.carrada + sendExtras.descarga : 0))}</b></p>
      {layout === "pallet" && <p className="text-xs text-muted-foreground">Frete {fmtBRL(selTotal)} · descarga no cliente {fmtBRL(sendExtras.descarga)} · frete indústria → depósito {fmtBRL(sendExtras.carrada)}</p>}
      {isSemalo && <div className="rounded-md border p-2 text-sm space-y-2" aria-label="Notas marcadas por região">
        {selSections.map((s) => <div key={s.key}>
          <div><b>{s.key === "teresina" ? "Teresina" : "Demais cidades"}:</b> {s.rows.length} nota(s) · {fmtBRL(s.rows.reduce((t, r) => t + r.valor_frete, 0))}</div>
          <Label htmlFor={`send-doc-${s.key}`} className="text-[11px]">{s.key === "teresina" ? "Nota fiscal de serviço (Teresina)" : "CT-e (demais cidades)"}</Label>
          <Input id={`send-doc-${s.key}`} className="h-8" maxLength={60} value={sendDocs[s.key]} onChange={(e) => setSendDocs({ ...sendDocs, [s.key]: e.target.value })} placeholder="Número do documento (opcional)" />
        </div>)}
      </div>}
      <div><Label>Data de envio</Label><Input aria-label="Data de envio" type="date" value={sendDate} onChange={(e) => setSendDate(e.target.value)} /></div>
      {(perDocument || isPaqueta) && <div><Label htmlFor="send-title">{isPaqueta ? "Título do envio" : "Número do título / envio"}</Label><Input id="send-title" maxLength={100} value={sendTitle} onChange={(e) => setSendTitle(e.target.value)} placeholder="Número particular desta cobrança" /></div>}
      {withBoleto && <>
        <div><Label htmlFor="send-boleto">Número do boleto</Label><Input id="send-boleto" maxLength={100} value={sendBoleto} onChange={(e) => setSendBoleto(e.target.value)} placeholder="Número do boleto desta cobrança" /></div>
        <div><Label htmlFor="send-due">Data de vencimento do boleto</Label><Input id="send-due" type="date" value={sendDue} onChange={(e) => setSendDue(e.target.value)} /></div>
      </>}
      <div><Label>Observação</Label><Textarea aria-label="Observação da cobrança" value={sendObs} onChange={(e) => setSendObs(e.target.value)} /></div>
      <DialogFooter><Button disabled={busy || !sendDate || ((perDocument || isPaqueta) && !sendTitle.trim()) || (withBoleto && !lopesBoletoValid(sendBoleto, sendDue))} onClick={async () => { if (isSemalo && !(await saveSemaloDocs())) return; if (await rpc(() => perDocument ? supabase.rpc("enviar_cobranca_titulo", { _financeiros: sel, _data: sendDate, _obs: sendObs, _titulo: sendTitle }) : isPaqueta ? supabase.rpc("enviar_cobranca_paqueta", { _financeiros: sel, _data: sendDate, _obs: sendObs, _titulo: sendTitle, _boleto_numero: sendBoleto, _boleto_vencimento: sendDue }) : layout === "tabela" ? supabase.rpc("enviar_cobranca_caruplast", { _financeiros: sel, _data: sendDate, _obs: sendObs, _paletes: sendTable.qty.paletes, _paletes_madeira: sendTable.qty.paletesMadeira, _carretas: sendTable.qty.carretas, _trucks: sendTable.qty.trucks, _tocos: sendTable.qty.tocos, _total_esperado: sendTable.total }) : layout === "pallet" ? supabase.rpc("enviar_cobranca_pallet", { _financeiros: sel, _data: sendDate, _obs: sendObs, _carrada: sendExtras.carrada }) : isLopes ? supabase.rpc("enviar_cobranca_lopes_boleto", { _financeiros: sel, _data: sendDate, _obs: sendObs, _boleto_numero: sendBoleto, _boleto_vencimento: sendDue }) : isRancheiro ? supabase.rpc("enviar_cobranca_rancheiro", { _financeiros: sel, _data: sendDate, _obs: sendObs, _boleto_numero: sendBoleto, _boleto_vencimento: sendDue }) : isFarLinhares ? supabase.rpc("enviar_cobranca_far_linhares", { _financeiros: sel, _data: sendDate, _obs: sendObs, _boleto_numero: sendBoleto, _boleto_vencimento: sendDue }) : isUrbanoFormosa ? supabase.rpc("enviar_cobranca_urbano_formosa", { _financeiros: sel, _data: sendDate, _obs: sendObs, _boleto_numero: sendBoleto, _boleto_vencimento: sendDue }) : isUrbanoSaoGabriel ? supabase.rpc("enviar_cobranca_urbano_sao_gabriel", { _financeiros: sel, _data: sendDate, _obs: sendObs }) : isNorsal ? supabase.rpc("enviar_cobranca_norsal", { _financeiros: sel, _data: sendDate, _obs: sendObs }) : isBanzeiro ? supabase.rpc("enviar_cobranca_banzeiro", { _financeiros: sel, _data: sendDate, _obs: sendObs }) : supabase.rpc("enviar_cobranca", { _financeiros: sel, _data: sendDate, _obs: sendObs }), "Cobrança registrada como enviada")) { setSend(false); setSel([]); setSendObs(""); setSendTitle(""); setSendBoleto(""); setSendDue(""); setSendDocs({ teresina: "", outras: "" }); } }}>Confirmar envio</Button></DialogFooter>
    </DialogContent></Dialog>
    <Dialog open={!!pay} onOpenChange={(o) => !o && !busy && setPay(null)}><DialogContent className="max-w-md"><DialogHeader><DialogTitle>Baixa de pagamento — cobrança #{pay?.c.numero}</DialogTitle></DialogHeader>
      {pay && <div className="space-y-2">
        <div><Label>Data do pagamento</Label><Input aria-label="Data do pagamento" type="date" value={pay.data} onChange={(e) => setPay({ ...pay, data: e.target.value })} /></div>
        <div><Label>Valor recebido (R$)</Label><Input aria-label="Valor recebido" type="number" step="0.01" min="0" value={pay.valor} onChange={(e) => setPay({ ...pay, valor: e.target.value })} /></div>
        <div><Label>Observação</Label><Input aria-label="Observação do pagamento" value={pay.obs} onChange={(e) => setPay({ ...pay, obs: e.target.value })} /></div>
        <div><Label>Comprovante (opcional)</Label><Input aria-label="Comprovante do pagamento" type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setPay({ ...pay, file: e.target.files?.[0] ?? null })} /></div>
      </div>}
      <DialogFooter><Button disabled={busy} onClick={async () => {
        let path: string | null = null;
        if (pay.file) { const { data: u } = await supabase.auth.getUser(); path = `cobrancas/${u.user?.id}/${pay.c.id}/${Date.now()}-${pay.file.name.replace(/[^\w.\-]/g, "_")}`; const up = await supabase.storage.from("ocorrencias").upload(path, pay.file); if (up.error) { toast.error(up.error.message); return; } }
        if (await rpc(() => supabase.rpc("registrar_pagamento_cobranca", { _cobranca: pay.c.id, _data: pay.data, _valor: Number(pay.valor), _obs: pay.obs, _path: path ?? "" }), "Pagamento registrado")) setPay(null);
      }}>Registrar pagamento</Button></DialogFooter>
    </DialogContent></Dialog>
    <Dialog open={!!undo} onOpenChange={(o) => !o && !busy && setUndo(null)}><DialogContent className="max-w-md"><DialogHeader><DialogTitle>Desfazer envio da cobrança #{undo?.c.numero}?</DialogTitle></DialogHeader>
      <p className="text-sm">As notas voltam para Pendentes de envio. O registro da cobrança fica no histórico.</p>
      <Textarea aria-label="Motivo para desfazer" placeholder="Motivo" value={undo?.motivo ?? ""} onChange={(e) => setUndo({ ...undo, motivo: e.target.value })} />
      <DialogFooter><Button variant="destructive" disabled={busy || (undo?.motivo ?? "").trim().length < 3} onClick={async () => { if (await rpc(() => supabase.rpc("cancelar_cobranca", { _id: undo.c.id, _motivo: undo.motivo }), "Envio desfeito")) setUndo(null); }}>Desfazer envio</Button></DialogFooter>
    </DialogContent></Dialog>
    <Dialog open={!!reverse} onOpenChange={(o) => !o && !busy && setReverse(null)}><DialogContent className="max-w-md"><DialogHeader><DialogTitle>Estornar baixa de {fmtBRL(reverse?.p.valor)}?</DialogTitle></DialogHeader>
      <p className="text-sm">A baixa fica registrada como estornada e o saldo volta a ficar pendente.</p>
      <Textarea aria-label="Motivo do estorno" placeholder="Motivo" value={reverse?.motivo ?? ""} onChange={(e) => setReverse({ ...reverse, motivo: e.target.value })} />
      <DialogFooter><Button variant="destructive" disabled={busy || (reverse?.motivo ?? "").trim().length < 3} onClick={async () => { if (await rpc(() => supabase.rpc("estornar_pagamento_cobranca", { _pagamento: reverse.p.id, _motivo: reverse.motivo }), "Baixa estornada")) setReverse(null); }}>Estornar</Button></DialogFooter>
    </DialogContent></Dialog>
    <Dialog open={!!memory} onOpenChange={() => setMemory(null)}><DialogContent className="max-h-[85vh] overflow-auto"><DialogHeader><DialogTitle>Composição do frete</DialogTitle></DialogHeader>
      {memory && <div className="text-sm space-y-1"><p>{memory.tabela} · versão {memory.versao}</p><p>{memory.origem} → {memory.destino} · {memory.distancia ?? "—"} km · {fmtNum(memory.peso, 2)} kg · NF {fmtBRL(memory.valor_nf)}</p>
        <p>Frete base: {fmtBRL(memory.base ?? 0)}</p>{memory.passos?.map((p: any, i: number) => <p key={i}>{p.nome || p.tipo}: base {fmtBRL(p.base)} → {fmtBRL(p.valor)}</p>)}<p className="font-bold">Total: {memory.total == null ? "Pendente" : fmtBRL(memory.total)}</p></div>}
    </DialogContent></Dialog>
  </div>;
}

function Reports({ rows, data, back }: { rows: (FinRow & { raw: any })[]; data: Data; back: () => void }) {
  const supplierName = useSupplierNames();
  const [f, setF] = useState({ fornecedor: "all", base: "entrega" as "entrega" | "envio" | "pagamento", de: "", ate: "", situacao: "all" });
  const cobById = new Map(data.cobrancas.map((c: any) => [c.id, c]));
  const itemByFin = new Map((data.items as Item[]).filter((i) => i.ativo).map((i) => [i.financeiro_id, i]));
  const suppliers = [...new Map(rows.map((r) => [supplierKey(r), supplierName(r.fornecedor_nome, r.raw.notas_fiscais?.cnpj_emissor, r.fornecedor_id)])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const lines = rows.flatMap((r) => {
    const it = itemByFin.get(r.id); const c: any = it ? cobById.get(it.cobranca_id) : undefined;
    const st = financeStage(r, it, c); if (!st) return [];
    if (f.fornecedor !== "all" && supplierKey(r) !== f.fornecedor) return [];
    const pays = c && it ? itemPayments(it, c, data.pagamentos as Pagamento[], data.allocations) : [];
    if (f.situacao !== "all" && f.situacao !== st && !(f.situacao === "parcial" && st === "enviada" && pays.length > 0)) return [];
    const lastPay = pays.map((p) => p.data).sort().at(-1) ?? null;
    const dateRef = f.base === "entrega" ? r.data_entrega : f.base === "envio" ? c?.enviada_em : lastPay;
    if ((f.de || f.ate) && !inPeriod(dateRef, f.de, f.ate)) return [];
    const recebido = pays.reduce((s, p) => s + p.valor, 0);
    return [{ r, st, c, recebido, lastPay, valor: c && it ? chargedItemValue(it, c) : r.valor_frete }];
  });
  const sum = (fn: (l: typeof lines[number]) => number) => lines.reduce((s, l) => s + fn(l), 0);
  const tot = { notas: lines.length, pend: sum((l) => (l.st === "pendente" && l.r.calculado ? l.valor : 0)), env: sum((l) => (l.st !== "pendente" ? l.valor : 0)), rec: sum((l) => l.recebido) };
  const ST: Record<string, string> = { pendente: "Pendente de envio", enviada: "Enviada", paga: "Paga" };
  const table = lines.map((l) => { const n = l.r.raw.notas_fiscais; return [supplierName(l.r.fornecedor_nome, n?.cnpj_emissor, l.r.fornecedor_id), n?.numero ?? "", n?.cliente ?? "", d(l.r.data_entrega), l.c ? `#${l.c.numero}` : "—", d(l.c?.enviada_em), d(l.lastPay), l.c || l.r.calculado ? fmtBRL(l.valor) : "Cálculo pendente", fmtBRL(l.recebido), ST[l.st] ?? l.st, data.docs.get(n?.id)?.numero ?? ""]; });
  const headers = ["Fornecedor", "NF", "Cliente", "Entrega", "Cobrança", "Envio", "Pagamento", "Frete", "Recebido", "Situação", "CT-e/NFS-e"];
  const summary = `${tot.notas} notas · Pendente de envio ${fmtBRL(tot.pend)} · Enviado ${fmtBRL(tot.env)} · Recebido ${fmtBRL(tot.rec)} · Saldo a receber ${fmtBRL(tot.env - tot.rec)}`;
  return <div>
    <button className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 mb-2" onClick={back}><ArrowLeft className="h-3 w-3" />Voltar</button>
    <PageHeader title="Relatórios financeiros" actions={<>
      <Button variant="outline" onClick={() => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headers, ...table]), "Financeiro"); XLSX.writeFile(wb, "transmerida-financeiro.xlsx"); }}><FileDown className="h-4 w-4 mr-1" />Excel</Button>
      <Button variant="outline" onClick={async () => downloadBlob(await tabularPdf("Relatório financeiro", headers, table, summary), "transmerida-financeiro.pdf")}><FileDown className="h-4 w-4 mr-1" />PDF</Button></>} />
    <div className="flex flex-wrap gap-2 items-end mb-3">
      <div><Label className="text-[11px]">Fornecedor</Label><select aria-label="Fornecedor do relatório" className="h-9 border rounded px-2 bg-background" value={f.fornecedor} onChange={(e) => setF({ ...f, fornecedor: e.target.value })}><option value="all">Todos</option>{suppliers.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      <div><Label className="text-[11px]">Período por</Label><select aria-label="Período por" className="h-9 border rounded px-2 bg-background" value={f.base} onChange={(e) => setF({ ...f, base: e.target.value as any })}><option value="entrega">Data de entrega</option><option value="envio">Data de envio da cobrança</option><option value="pagamento">Data de pagamento</option></select></div>
      <div><Label className="text-[11px]">Mês</Label><Input aria-label="Mês do relatório" type="month" className="h-9 w-40" onChange={(e) => { if (!e.target.value) return setF({ ...f, de: "", ate: "" }); const r = monthRange(e.target.value); setF({ ...f, de: r.from, ate: r.to }); }} /></div>
      <div><Label className="text-[11px]">Ano</Label><Input aria-label="Ano do relatório" type="number" className="h-9 w-24" onChange={(e) => { const y = e.target.value; setF({ ...f, de: y.length === 4 ? `${y}-01-01` : "", ate: y.length === 4 ? `${y}-12-31` : "" }); }} /></div>
      <div><Label className="text-[11px]">De</Label><Input aria-label="Relatório de" type="date" className="h-9" value={f.de} onChange={(e) => setF({ ...f, de: e.target.value })} /></div>
      <div><Label className="text-[11px]">Até</Label><Input aria-label="Relatório até" type="date" className="h-9" value={f.ate} onChange={(e) => setF({ ...f, ate: e.target.value })} /></div>
      <div><Label className="text-[11px]">Situação</Label><select aria-label="Situação financeira" className="h-9 border rounded px-2 bg-background" value={f.situacao} onChange={(e) => setF({ ...f, situacao: e.target.value })}><option value="all">Todas</option><option value="pendente">Pendentes de envio</option><option value="enviada">Enviadas (aguardando)</option><option value="parcial">Com pagamento parcial</option><option value="paga">Pagas</option></select></div>
    </div>
    <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-3 text-sm">
      {[["Notas", fmtNum(tot.notas)], ["Pendente de envio", fmtBRL(tot.pend)], ["Valor enviado", fmtBRL(tot.env)], ["Valor recebido", fmtBRL(tot.rec)], ["Saldo a receber", fmtBRL(tot.env - tot.rec)]].map(([k, v]) => <div key={k} className="bg-card border rounded p-2"><div className="text-[10px] uppercase text-muted-foreground">{k}</div><div className="font-bold">{v}</div></div>)}
    </div>
    <div className="bg-card border rounded-md overflow-auto"><table className="table-erp min-w-max"><thead><tr>{headers.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{table.map((row, i) => <tr key={i}>{row.map((c, j) => <td key={j}>{c}</td>)}</tr>)}{!table.length && <tr><td colSpan={headers.length} className="text-center text-muted-foreground py-6">Nada neste filtro.</td></tr>}</tbody></table></div>
  </div>;
}
