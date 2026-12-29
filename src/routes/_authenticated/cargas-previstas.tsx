import { supplierLabelFromNotes } from "@/lib/supplier-display";
import { useSupplierNames } from "@/hooks/useSupplierNames";
import { pageHead } from "@/lib/page-head";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { DepositoTabs } from "@/components/DepositoTabs";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { ENTRADA_STATUS_LABEL } from "@/lib/agenda";
import { fmtBRL, fmtDate, fmtDateTime, fmtNum } from "@/lib/format";
import { lerXmls } from "@/lib/nfe-import";
import { MeuDanfeDialog } from "@/components/MeuDanfe";
import { importGroupKey, manualGroupError, inboundDeleteError, inboundDeleteNeedsReason, parseDeletePreview, deletePreviewReady } from "@/lib/nfe-rules";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { Plus, Upload, CheckCircle2, Trash2, ChevronRight, ChevronDown, AlertTriangle, Calculator } from "lucide-react";
import { OcorrenciaBadge, OcorrenciaGrupoBadge, RegistrarOcorrencia } from "@/components/Ocorrencias";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { ReceivingDocuments, ReceivingOccurrences, ReceivingHistory, useReceivingChecklist } from "@/components/ReceivingDocuments";
import { hasReceivingDivergence, type ReceivingData } from "@/lib/receiving-rules";
import { useOcorrencias } from "@/components/Ocorrencias";
import { InboundOccurrenceItems } from "@/components/InboundOccurrenceItems";
import { LoadLifecycleActions, LoadStateFilter, LoadStateInfo } from "@/components/LoadLifecycle";
import { canAddInboundNotes, inboundStatusOptions, LOAD_STATE_LABEL } from "@/lib/load-lifecycle";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ReceivingOccurrenceDocuments } from "@/components/ReceivingOccurrenceDocuments";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { FilterTh } from "@/components/ColumnFilter";
import { sortByDataCarregamento } from "@/lib/default-order";
import { applyColumnFilters, cascadeOptions, hasActiveFilters, parseColumnSort, sortRows, type ColFilters, type ColSort } from "@/lib/column-filters";
import { esc, openReport, tableHtml } from "@/lib/print-report";
import { Printer } from "lucide-react";
import { inboundSuppliers, supplierCards } from "@/lib/inbound-supplier-cards";
import { useClientAliases } from "@/hooks/useClientAliases";
import { NotaLink } from "@/components/Consulta";
import { buildPicklist } from "@/lib/picklist";
import { picklistPdf } from "@/lib/picklist-pdf";
import { downloadBlob } from "@/lib/occurrence-pdf";
import { ClipboardList, Layers } from "lucide-react";
import { ConsultaFreteDialog } from "@/components/FreightConsultation";
import { CteImportButton, useCteImport, useNoteDocs } from "@/components/CteImport";
import { PrintColumnsDialog, usePrintColumns } from "@/components/PrintColumns";
import { docLabel } from "@/lib/cte-import";
import { DEFAULT_INBOUND_PRINT_COLUMNS, INBOUND_PRINT_COLUMNS, inboundPrintData } from "@/lib/inbound-print-columns";
import { ManualNoteDialog } from "@/components/ManualNoteDialog";
import { SeparationCheck } from "@/components/SeparationCheck";
import { LoadProductSearch } from "@/components/LoadProductSearch";
import { PackageSearch } from "lucide-react";

export const Route = createFileRoute("/_authenticated/cargas-previstas")({
  validateSearch: (search: Record<string, unknown>): { carga?: string; noteFilters?: ColFilters; noteSort?: ColSort; groupFilters?: ColFilters; groupSort?: ColSort } => {
    const result: { carga?: string; noteFilters?: ColFilters; noteSort?: ColSort; groupFilters?: ColFilters; groupSort?: ColSort } = {};
    if (typeof search["carga"] === "string") result.carga = search["carga"];
    for (const key of ["noteFilters", "groupFilters"] as const) {
      const value = search[key];
      if (value && typeof value === "object" && !Array.isArray(value)) result[key] = Object.fromEntries(Object.entries(value).filter(([, v]) => Array.isArray(v) && v.every(x => typeof x === "string")));
    }
    for (const key of ["noteSort", "groupSort"] as const) {
      const value = search[key];
      const sort = parseColumnSort(value);
      if (sort) result[key] = sort;
    }
    return result;
  },
  head: () => pageHead("Cargas de Entrada", "Transportes vindos dos fornecedores, antes do recebimento"),
  component: CargasEntradaPage,
});

const STATUS_COLOR: Record<string, string> = {
  prevista: "bg-muted text-foreground border-border",
  em_transito: "bg-info/15 text-info border-info/30",
  recebida_parcial: "bg-warning/15 text-warning-tint-foreground border-warning/40",
  recebida: "bg-success/15 text-success-ink border-success/30",
  cancelada: "bg-destructive/10 text-destructive-ink border-destructive/30",
};
const EMPTY = { numero_transporte: "", transportadora: "", fornecedor: "", motorista: "", placa: "", data_carregamento: "", previsao_chegada: "", status: "prevista", observacoes: "" };

const sum = (ns: any[]) => ns.reduce((a, n) => ({ notas: a.notas + 1, peso: a.peso + Number(n.peso ?? 0), volumes: a.volumes + Number(n.volumes ?? 0), valor: a.valor + Number(n.valor ?? 0) }), { notas: 0, peso: 0, volumes: 0, valor: 0 });

function CargasEntradaPage() {
  const { canWrite, canFinance } = useAuth();
  const search = useSearch({ from: "/_authenticated/cargas-previstas" });
  const [form, setForm] = useState<any>(null);
  const navigate = useNavigate({ from: "/cargas-previstas" });
  const openId = search.carga ?? null;
  const setOpenId = (id: string | null) => navigate({ search: prev => ({ ...prev, carga: id ?? undefined, noteFilters: undefined, noteSort: undefined, groupFilters: undefined, groupSort: undefined }), replace: true });
  const [statusF, setStatusF] = useState("__all__");
  const [stateF, setStateF] = useState("ativa");
  const qc = useQueryClient();

  const { data: cargas = [] } = useQuery({
    queryKey: ["cargas-entrada"],
    queryFn: async () => {
      const { data, error } = await supabase.from("cargas_entrada")
        .select("*, notas_fiscais(peso, volumes, valor, recebida, fornecedor, cnpj_emissor)").order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const [cf, setCf] = useState<ColFilters>({});
  const [sort, setSort] = useState<ColSort>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [printing, setPrinting] = useState(false);
  const [freteOpen, setFreteOpen] = useState(false);
  const printCols = usePrintColumns("cargas-entrada", INBOUND_PRINT_COLUMNS, DEFAULT_INBOUND_PRINT_COLUMNS);
  const alias = useClientAliases();
  const supplierName = useSupplierNames();
  const [visao, setVisao] = useState<"fornecedor" | "todas">("fornecedor");
  const [fornCard, setFornCard] = useState<string | null>(null);
  const stateBase = cargas.filter(c => (statusF === "__all__" || c.status === statusF) && (stateF === "todas" || c.situacao === stateF));
  const base = fornCard ? stateBase.filter((c: any) => inboundSuppliers(c).includes(fornCard)) : stateBase;
  const cards = supplierCards(stateBase);
  const supplierLabel = (value: string) => supplierLabelFromNotes(value, stateBase.flatMap(c => c.notas_fiscais), supplierName);
  const get: Record<string, (c: any) => string> = {
    transp: (c) => c.numero_transporte ?? "", transportadora: (c) => c.transportadora ?? "", forn: (c) => supplierLabelFromNotes(c.fornecedor, c.notas_fiscais ?? [], supplierName),
    mot: (c) => [c.motorista, c.placa].filter(Boolean).join(" • "), carreg: (c) => fmtDate(c.data_carregamento && c.data_carregamento + "T12:00") ?? "",
    prev: (c) => fmtDate(c.previsao_chegada && c.previsao_chegada + "T12:00") ?? "", cheg: (c) => fmtDateTime(c.data_chegada) ?? "",
    notas: (c) => String(sum(c.notas_fiscais ?? []).notas), peso: (c) => fmtNum(sum(c.notas_fiscais ?? []).peso, 2), vol: (c) => fmtNum(sum(c.notas_fiscais ?? []).volumes),
    valor: (c) => fmtBRL(sum(c.notas_fiscais ?? []).valor), status: (c) => ENTRADA_STATUS_LABEL[c.status] ?? c.status, sit: (c) => LOAD_STATE_LABEL[c.situacao] ?? c.situacao,
  };
  const numeric: Record<string, (c: any) => number> = { notas: (c) => sum(c.notas_fiscais ?? []).notas, peso: (c) => sum(c.notas_fiscais ?? []).peso, vol: (c) => sum(c.notas_fiscais ?? []).volumes, valor: (c) => sum(c.notas_fiscais ?? []).valor,
    carreg: (c) => Date.parse(c.data_carregamento ?? "9999-12-31"), prev: (c) => Date.parse(c.previsao_chegada ?? "9999-12-31"), cheg: (c) => Date.parse(c.data_chegada ?? "9999-12-31") };
  const rows = sort ? sortRows(applyColumnFilters(base, cf, get), sort, get, numeric) : sortByDataCarregamento(applyColumnFilters(base, cf, get) as any[], "desc");
  const th = (k: string, label: string, cls = "") => <FilterTh label={label} colKey={k} className={cls} options={() => cascadeOptions(base, cf, get, k)} filters={cf} setFilters={setCf} sort={sort} setSort={setSort} />;
  async function imprimirCargas() {
    const list = rows.filter((c: any) => sel.has(c.id));
    const printColumns = printCols.selected;
    if (!list.length || !printColumns.length) return;
    setPrinting(true);
    try {
      const { data: ns, error } = await supabase.from("notas_fiscais").select("id,carga_entrada_id,grupo_importacao,numero,fornecedor,cnpj_emissor,cliente,cnpj_destinatario,cidade,uf,peso,volumes,valor").in("carga_entrada_id", list.map((c: any) => c.id)).order("numero");
      if (error) throw error;
      const docs = new Map<string, string>();
      if (printColumns.includes("cte")) for (let i = 0; i < (ns ?? []).length; i += 200) {
        const r = await supabase.from("documentos_cobranca_nota").select("nota_id,tipo,numero").in("nota_id", (ns ?? []).slice(i, i + 200).map((n) => n.id));
        for (const d of r.data ?? []) docs.set(d.nota_id, docLabel(d));
      }
      let body = ""; const all = new Map<string, any>();
      for (const c of list) {
        const notas = [...new Map((ns ?? []).filter((n) => n.carga_entrada_id === c.id).map((n) => [n.id, { ...n, cliente: alias(n.cliente, n.cnpj_destinatario), fornecedor: supplierName(n.fornecedor, n.cnpj_emissor), cte: docs.get(n.id) ?? "" }])).values()];
        notas.forEach((n) => all.set(n.id, n));
        const t = sum(notas);
        // Notes imported together (same import group) print on one line, as in the grouped view.
        const printed = inboundPrintData(printColumns, { ...c, fornecedor: supplierLabelFromNotes(c.fornecedor, (ns ?? []).filter(n => n.carga_entrada_id === c.id), supplierName) }, notas, (n) => importGroupKey(n));
        // One fixed grid for every load; grouped NF text fits inside it, never resizes a single table.
        body += `<h2>Carga ${esc(c.numero_transporte || "—")} — ${esc(ENTRADA_STATUS_LABEL[c.status] ?? c.status)}${c.situacao !== "ativa" ? ` (${esc(LOAD_STATE_LABEL[c.situacao])})` : ""}</h2>`
          + tableHtml(printed.headers, printed.rows, printed.right, printed.widths, printed.fit)
          + `<p><b>Subtotal: ${t.notas} NF | ${fmtNum(t.peso, 2)} kg | ${fmtNum(t.volumes)} volumes | ${fmtBRL(t.valor)}</b></p>`;
      }
      const g = sum([...all.values()]);
      const emTransito = list.filter((c: any) => c.status === "em_transito").length;
      const ok = openReport("Relatório de Cargas de Entrada em Trânsito", [`Cargas selecionadas: ${list.length} (${emTransito} em trânsito; demais com a situação real indicada em cada carga)`],
        body + `<h2>Total geral</h2><p><b>${list.length} carga(s) | ${g.notas} NF | ${fmtNum(g.peso, 2)} kg | ${fmtNum(g.volumes)} volumes | ${fmtBRL(g.valor)}</b></p>`);
      if (!ok) toast.error("Permita pop-ups para imprimir");
    } catch (e: any) { toast.error(e.message); } finally { setPrinting(false); }
  }

  const salvar = useMutation({
    mutationFn: async (f: any) => {
      const payload = { numero_transporte: f.numero_transporte, transportadora: f.transportadora, fornecedor: f.fornecedor, motorista: f.motorista, placa: f.placa, veiculo_id:f.veiculo_id||null, data_carregamento: f.data_carregamento || null, previsao_chegada: f.previsao_chegada || null, status: f.status, observacoes: f.observacoes };
      const r = f.id ? await supabase.from("cargas_entrada").update(payload).eq("id", f.id)
        : await supabase.from("cargas_entrada").insert(payload);
      if (r.error) throw r.error;
    },
    onSuccess: () => { toast.success("Carga salva"); setForm(null); qc.invalidateQueries({ queryKey: ["cargas-entrada"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div>
      <DepositoTabs />
      <PageHeader title="Cargas de Entrada" subtitle="Transportes vindos dos fornecedores — notas só entram no depósito após confirmar a chegada"
        actions={<>
          <LoadStateFilter value={stateF} onChange={setStateF} />
          <Select value={statusF} onValueChange={setStatusF}>
            <SelectTrigger className="h-9 w-48"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="__all__">Todos os status</SelectItem>
              {Object.entries(ENTRADA_STATUS_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
          </Select>
          {hasActiveFilters(cf) || sort ? <Button size="sm" variant="ghost" className="h-9" onClick={() => { setCf({}); setSort(null); }}>Limpar filtros</Button> : null}
          <CteImportButton />
          <PrintColumnsDialog cols={printCols} />
          {canFinance && <Button size="sm" variant="outline" className="h-9" disabled={!rows.some((c) => sel.has(c.id))} onClick={() => setFreteOpen(true)}><Calculator className="h-4 w-4 mr-1" />CONSULTAR FRETE{sel.size ? ` (${sel.size})` : ""}</Button>}
          <Button size="sm" variant="outline" className="h-9" disabled={!rows.some((c) => sel.has(c.id)) || printing} onClick={() => printCols.ask(imprimirCargas)}><Printer className="h-4 w-4 mr-1" />IMPRIMIR CARGAS{sel.size ? ` (${sel.size})` : ""}</Button>
          {canWrite && <Button size="sm" className="h-9" onClick={() => setForm({ ...EMPTY })}><Plus className="h-4 w-4 mr-1" />Nova carga de entrada</Button>}
        </>} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button size="sm" variant={visao === "fornecedor" ? "default" : "outline"} onClick={() => { setVisao("fornecedor"); setFornCard(null); }}>Por fornecedor</Button>
        <Button size="sm" variant={visao === "todas" ? "default" : "outline"} onClick={() => setVisao("todas")}>Todas as cargas</Button>
        {fornCard && visao === "todas" && <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs">Fornecedor: <b>{supplierLabel(fornCard)}</b><button aria-label="Remover filtro de fornecedor" onClick={() => setFornCard(null)}>✕</button></span>}
      </div>
      {visao === "fornecedor" ? <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {cards.map((k) => <button key={k.fornecedor} type="button" onClick={() => { setFornCard(k.fornecedor); setVisao("todas"); }}
          className={`text-left border rounded-lg p-3 flex flex-col gap-2 shadow-sm hover:shadow-md transition-shadow ${k.transito ? "bg-transit border-transit-border" : "bg-card"}`}>
          <div className="text-lg font-bold leading-tight line-clamp-2 min-h-[2.75rem]">{supplierLabel(k.fornecedor)}</div>
          <div className="grid grid-cols-3 gap-1 text-center">
            <div><div className={`text-[15px] leading-tight tabular-nums ${k.transito ? "font-bold" : "font-medium"}`}>{k.transito}</div><div className="text-[10px] uppercase text-muted-foreground">Em trânsito</div></div>
            <div><div className="text-[15px] leading-tight font-medium tabular-nums">{k.recebidas}</div><div className="text-[10px] uppercase text-muted-foreground">Recebidas</div></div>
            <div><div className="text-[15px] leading-tight font-medium tabular-nums">{k.total}</div><div className="text-[10px] uppercase text-muted-foreground">Total</div></div>
          </div>
        </button>)}
        {!cards.length && <p className="text-sm text-muted-foreground col-span-full">Nenhuma carga de entrada neste filtro.</p>}
      </div> :
      <div className="bg-card border rounded-md overflow-auto">
        <table className="table-erp">
          <thead><tr>
            <th className="w-8"><Checkbox aria-label="Selecionar todas as cargas filtradas" checked={rows.length > 0 && rows.every((c: any) => sel.has(c.id))} onCheckedChange={(v) => setSel(v === true ? new Set(rows.map((c: any) => c.id)) : new Set())} /></th>
            {th("transp", "Transporte")}{th("transportadora", "Transportadora")}{th("forn", "Fornecedor")}{th("mot", "Motorista / Placa")}{th("carreg", "Carregamento")}
            {th("prev", "Previsão")}{th("cheg", "Chegada")}{th("notas", "Notas", "text-right")}{th("peso", "Peso (kg)", "text-right")}
            {th("vol", "Volumes", "text-right")}{th("valor", "Valor", "text-right")}{th("status", "Status")}{th("sit", "Situação")}<th>Ações</th>
          </tr></thead>
          <tbody>
            {rows.map((c: any) => { const t = sum(c.notas_fiscais ?? []); return (
              <tr key={c.id} className={`cursor-pointer ${sel.has(c.id) ? "bg-accent/40" : ""}`} onClick={() => setOpenId(c.id)}>
                <td onClick={e => e.stopPropagation()}><Checkbox aria-label={`Selecionar carga ${c.numero_transporte}`} checked={sel.has(c.id)} onCheckedChange={(v) => { const s = new Set(sel); if (v === true) s.add(c.id); else s.delete(c.id); setSel(s); }} /></td>
                <td className="font-semibold">{c.numero_transporte || "—"}</td><td>{c.transportadora || "—"}</td><td>{supplierLabelFromNotes(c.fornecedor, c.notas_fiscais ?? [], supplierName) || "—"}</td>
                <td>{[c.motorista, c.placa].filter(Boolean).join(" • ") || "—"}</td>
                <td>{fmtDate(c.data_carregamento && c.data_carregamento + "T12:00")}</td><td>{fmtDate(c.previsao_chegada && c.previsao_chegada + "T12:00")}</td>
                <td>{fmtDateTime(c.data_chegada)}</td>
                <td className="text-right">{t.notas}</td><td className="text-right">{fmtNum(t.peso, 2)}</td><td className="text-right">{fmtNum(t.volumes)}</td>
                <td className="text-right">{fmtBRL(t.valor)}</td>
                <td><StatusBadge className={STATUS_COLOR[c.status]}>{ENTRADA_STATUS_LABEL[c.status]}</StatusBadge></td>
                <td>{LOAD_STATE_LABEL[c.situacao]}</td>
                <td onClick={e => e.stopPropagation()}><LoadLifecycleActions id={c.id} kind="entrada" state={c.situacao} /></td>
              </tr>); })}
            {rows.length === 0 && <tr><td colSpan={15} className="text-center text-muted-foreground py-8">Nenhuma carga nesta situação</td></tr>}
          </tbody>
        </table>
      </div>}

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>{form?.id ? "Editar carga de entrada" : "Nova carga de entrada"}</DialogTitle></DialogHeader>
          {form && <CargaForm form={form} setForm={setForm} />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
            <Button disabled={salvar.isPending} onClick={() => salvar.mutate(form)}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConsultaFreteDialog open={freteOpen} onOpenChange={setFreteOpen} loadIds={rows.filter((c: any) => sel.has(c.id)).map((c: any) => c.id)} title={`Consulta de Frete — ${sel.size} Carga${sel.size === 1 ? " de Entrada" : "s de Entrada"}`} />
      {openId && <DetalheCarga id={openId} onClose={() => setOpenId(null)} onEdit={(c) => { setOpenId(null); setForm(c); }} />}
    </div>
  );
}

function F({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return <div className={`space-y-1 ${className}`}><Label className="text-[11px]">{label}</Label>{children}</div>;
}

function FornecedorSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const supplierName = useSupplierNames();
  const { data: lista = [] } = useQuery({
    queryKey: ["fornecedores-lista"],
    queryFn: async () => (await supabase.from("fornecedores").select("id,nome,cnpj").order("nome")).data ?? [],
  });
  const nomes = [...new Set(lista.map((f: any) => f.nome))];
  if (value && !nomes.includes(value)) nomes.unshift(value);
  return (
    <Select value={value || undefined} onValueChange={onChange}>
      <SelectTrigger><SelectValue placeholder={lista.length ? "Selecione o fornecedor" : "Nenhum fornecedor cadastrado — importe um XML"} /></SelectTrigger>
      <SelectContent>{nomes.map((n) => <SelectItem key={n} value={n}>{supplierName(n)}</SelectItem>)}</SelectContent>
    </Select>
  );
}

function CargaForm({ form, setForm }: { form: any; setForm: (f: any) => void }) {
  const inp = (k: string, type = "text") => <Input type={type} value={form[k] ?? ""} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />;
  return (
    <div className="grid grid-cols-2 gap-3">
      <F label="Número do transporte">{inp("numero_transporte")}</F>
      <F label="Transportadora de origem">{inp("transportadora")}</F>
      <F label="Fornecedor / embarcador" className="col-span-2"><FornecedorSelect value={form.fornecedor ?? ""} onChange={(v) => setForm({ ...form, fornecedor: v })} /></F>
      <F label="Motorista">{inp("motorista")}</F>
      <F label="Placa">{inp("placa")}</F>
      <F label="Data de carregamento na origem">{inp("data_carregamento", "date")}</F>
      <F label="Previsão de chegada">{inp("previsao_chegada", "date")}</F>
      <F label="Status">
        <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{inboundStatusOptions(form).map((k) => <SelectItem key={k} value={k}>{ENTRADA_STATUS_LABEL[k]}</SelectItem>)}</SelectContent>
        </Select>
      </F>
      <F label="Observações" className="col-span-2"><Textarea rows={2} value={form.observacoes ?? ""} onChange={(e) => setForm({ ...form, observacoes: e.target.value })} /></F>
      <p className="col-span-2 text-[11px] text-muted-foreground">"Recebida" fica disponível aqui depois que a chegada já foi confirmada pelo botão Confirmar Chegada.</p>
    </div>
  );
}

function DetalheCarga({ id, onClose, onEdit }: { id: string; onClose: () => void; onEdit: (c: any) => void }) {
  const alias = useClientAliases();
  const supplierName = useSupplierNames();
  const occurrenceMap = useOcorrencias();
  const allOccurrences = useOcorrencias(true);
  const hasOccurrence = (nid: string) => allOccurrences.has(nid);
  const { canWrite, canFinance } = useAuth();
  const qc = useQueryClient();
  const xmlRef = useRef<HTMLInputElement>(null);
  const importMode = useRef<"individual" | "agrupada">("individual");
  const cte = useCteImport();
  const [openChave, setOpenChave] = useState(false);
  const [openManual, setOpenManual] = useState(false);
  const [editingNote, setEditingNote] = useState<any>(null);
  const [lerCodigos, setLerCodigos] = useState(false);
  const [importando, setImportando] = useState(false);
  const [gerandoPicklist, setGerandoPicklist] = useState(false);
  const [sobraFalta, setSobraFalta] = useState(false);
  const [resultado, setResultado] = useState<{ importadas: number; erros: string[] } | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const [modo, setModo] = useState<"individual" | "agrupada">("individual");
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [selNotas, setSelNotas] = useState<Set<string>>(new Set());
  const [freteNotas, setFreteNotas] = useState<any[] | null>(null);
  const [ocNota, setOcNota] = useState<any>(null);
  const [agrupando, setAgrupando] = useState(false);
  const noteDocs = useNoteDocs();
  const { data } = useQuery({
    queryKey: ["carga-entrada", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("cargas_entrada").select("*").eq("id", id).single();
      if (error) throw error;
      const notes = [];
      for (let from = 0; ; from += 1000) {
        const r = await supabase.from("notas_fiscais").select("*").eq("carga_entrada_id", id).order("id").range(from, from + 999);
        if (r.error) throw r.error;
        notes.push(...(r.data || []));
        if (!r.data || r.data.length < 1000) break;
      }
      return { ...data, notas_fiscais: notes };
    },
  });
  const notas: any[] = data?.notas_fiscais ?? [];
  const search = useSearch({ from: "/_authenticated/cargas-previstas" });
  const navigate = useNavigate({ from: "/cargas-previstas" });
  const filters = (modo === "individual" ? search.noteFilters : search.groupFilters) ?? {};
  const noteSort = (modo === "individual" ? search.noteSort : search.groupSort) ?? null;
  const setFilters = (value: ColFilters) => navigate({ search: prev => ({ ...prev, [modo === "individual" ? "noteFilters" : "groupFilters"]: value }), replace: true });
  const setNoteSort = (value: ColSort) => navigate({ search: prev => ({ ...prev, [modo === "individual" ? "noteSort" : "groupSort"]: value }), replace: true });
  const noteGet: Record<string, (n: any) => string> = {
    numero: n => n.numero ?? "", fornecedor: n => supplierName(n.fornecedor, n.cnpj_emissor),
    cliente: n => alias(n.cliente, n.cnpj_destinatario), cidade: n => [n.cidade, n.uf].filter(Boolean).join("/"),
    peso: n => fmtNum(n.peso, 2), volumes: n => String(n.volumes ?? ""), valor: n => fmtBRL(n.valor),
    cte: n => docLabel(noteDocs.get(n.id)), recebida: n => n.recebida ? "Sim" : "Não",
  };
  const visibleNotes = sortRows(applyColumnFilters(notas, search.noteFilters ?? {}, noteGet), search.noteSort ?? null, noteGet, {
    peso: n => Number(n.peso ?? 0), volumes: n => Number(n.volumes ?? 0), valor: n => Number(n.valor ?? 0),
  });
  const t = useMemo(() => sum(notas), [notas]);
  const grupos = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const n of notas) { const k = importGroupKey(n); m.set(k, [...(m.get(k) ?? []), n]); }
    return Array.from(m.entries()).map(([k, ns]) => ({ k, ns, t: sum(ns) })).sort((a, b) => String(a.ns[0].cliente).localeCompare(String(b.ns[0].cliente)));
  }, [notas]);
  const groupGet: Record<string, (g: typeof grupos[number]) => string> = {
    cliente: g => alias(g.ns[0].cliente, g.ns[0].cnpj_destinatario), cnpj: g => g.ns[0].cnpj_destinatario ?? "",
    cidade: g => [g.ns[0].cidade, g.ns[0].uf].filter(Boolean).join("/"), notas: g => String(g.t.notas),
    numero: g => g.ns.map(n => n.numero).join(", "), peso: g => fmtNum(g.t.peso, 2), volumes: g => fmtNum(g.t.volumes),
    valor: g => fmtBRL(g.t.valor), cte: g => [...new Set(g.ns.map(n => docLabel(noteDocs.get(n.id))).filter(Boolean))].join(", "),
  };
  const visibleGroups = sortRows(applyColumnFilters(grupos, search.groupFilters ?? {}, groupGet), search.groupSort ?? null, groupGet, {
    notas: g => g.t.notas, peso: g => g.t.peso, volumes: g => g.t.volumes, valor: g => g.t.valor,
  });
  const noteTh = (key: string, label: string, className = "") => <FilterTh label={label} colKey={key} className={className} filters={filters} setFilters={setFilters} sort={noteSort} setSort={setNoteSort}
    options={() => modo === "individual" ? cascadeOptions(notas, filters, noteGet, key) : cascadeOptions(grupos, filters, groupGet, key)} />;
  const inativa = data && data.situacao !== "ativa";
  const podeAdicionar = data && canAddInboundNotes(data);
  const [removeIds, setRemoveIds] = useState<string[]>([]);
  const [removendo, setRemovendo] = useState(false);
  const [removeMotivo, setRemoveMotivo] = useState("");
  const refresh = () => { qc.invalidateQueries({ queryKey: ["carga-entrada", id] }); qc.invalidateQueries({ queryKey: ["cargas-entrada"] }); qc.invalidateQueries({ queryKey: ["notas"] }); };

  async function importar(files: FileList | File[]) {
    if (!canWrite || !podeAdicionar || importando) return;
    setImportando(true);
    try {
      const { ok, erros, nomes } = await lerXmls(files);
      let importadas = 0;
      const gruposImportados = new Map<string, string>();
      for (const p of ok) {
        const destinatario = p.cnpj_destinatario.replace(/\D/g, "");
        if (importMode.current === "agrupada" && !destinatario) { erros.push(`${nomes.get(p.chave_nfe)}: destinatário sem CNPJ/CPF; importe individualmente`); continue; }
        if (!gruposImportados.has(destinatario)) gruposImportados.set(destinatario, crypto.randomUUID());
        const { error } = await supabase.from("notas_fiscais").insert({
          ...p, origem: "xml", status: "disponivel", recebida: false, carga_entrada_id: id,
          grupo_importacao: importMode.current === "agrupada" ? gruposImportados.get(destinatario) : null,
        });
        if (error) erros.push(`${nomes.get(p.chave_nfe)}: ${error.code === "23505" ? "NF já cadastrada; não foi duplicada" : error.message}`);
        else importadas++;
      }
      setModo(importMode.current);
      if (importadas) toast.success(`${importadas} nota(s) importada(s)`); else if (erros.length) toast.error("Nenhuma nota importada");
      setResultado({ importadas, erros });
      refresh();
    } catch (e: any) { setResultado({ importadas: 0, erros: [e?.message ?? "Falha ao ler os arquivos"] }); } finally { setImportando(false); }
  }

  const selecionadas = notas.filter(n => selNotas.has(n.id));
  const podeSelecionar = canFinance || canWrite;
  async function alterarGrupo(acao: "agrupar" | "desagrupar" | "cliente") {
    if (!canWrite || inativa || agrupando) return;
    if (acao === "agrupar") { const erro = manualGroupError(selecionadas); if (erro) { toast.error(erro); return; } }
    setAgrupando(true);
    try {
      const ids = selecionadas.map(n => n.id);
      const r = acao === "agrupar" ? await supabase.rpc("agrupar_notas_entrada", { _carga: id, _notas: ids })
        : acao === "desagrupar" ? await supabase.rpc("desagrupar_notas_entrada", { _carga: id, _notas: ids })
        : await supabase.rpc("agrupar_notas_entrada_por_cliente", { _carga: id });
      if (r.error) throw r.error;
      if (acao === "agrupar") toast.success(`${ids.length} notas agrupadas`);
      else if (acao === "desagrupar") toast.success(r.data ? `${r.data} nota(s) desagrupada(s)` : "As notas selecionadas já estavam individuais");
      else toast.success(r.data ? `${r.data} cliente(s) com notas agrupadas` : "Nenhum cliente com mais de uma nota para agrupar");
      setSelNotas(new Set());
      if (acao !== "desagrupar") setModo("agrupada");
      await qc.invalidateQueries();
    } catch (e: any) { toast.error(e?.message ?? "Não foi possível alterar o agrupamento"); } finally { setAgrupando(false); }
  }

  async function gerarPicklist() {
    if (!data) return;
    const p = buildPicklist(notas);
    if (!p.lines.length) { toast.error("Nenhuma nota desta carga possui produtos armazenados. Recupere-os com o XML original."); return; }
    setGerandoPicklist(true);
    try {
      const blob = await picklistPdf({ transporte: data.numero_transporte ?? "", fornecedor: supplierLabelFromNotes(data.fornecedor, notas, supplierName), transportadora: data.transportadora ?? "", motorista: data.motorista ?? "", placa: data.placa ?? "", notas: notas.length, emitidoEm: fmtDateTime(new Date().toISOString()) }, p);
      downloadBlob(blob, `picklist-${data.numero_transporte || "carga"}.pdf`);
      if (p.semItens.length) toast.warning(`${p.semItens.length} nota(s) sem produtos armazenados ficaram fora do picklist: ${p.semItens.join(", ")}`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível gerar o picklist"); } finally { setGerandoPicklist(false); }
  }

  // What leaves with each note (load, delivery, charge…) comes from the same server rule the deletion applies.
  const removePreview = useQuery({
    queryKey: ["previa-exclusao-notas", id, removeIds],
    enabled: removeIds.length > 0 && canWrite,
    staleTime: 0,
    queryFn: async () => {
      const { data: previa, error } = await supabase.rpc("previa_exclusao_notas_entrada", { _carga: id, _notas: removeIds });
      if (error) throw error;
      return parseDeletePreview(previa);
    },
  });
  const removeSelected = notas.filter(n => removeIds.includes(n.id));
  const removeNeedsReason = inboundDeleteNeedsReason(removeSelected, hasOccurrence, removePreview.data ?? []);
  const removeReady = deletePreviewReady(removePreview.data, removeIds);

  async function remover() {
    if (!canWrite || inativa || removendo) return;
    const selected = removeSelected;
    const blocked = inboundDeleteError(selected);
    if (blocked || selected.length !== removeIds.length) { toast.error(blocked ?? "Seleção desatualizada; selecione novamente"); return; }
    if (!removeReady) { toast.error("Aguarde a conferência do que será excluído junto com a nota"); return; }
    const motivo = removeMotivo.trim();
    if (removeNeedsReason && !motivo) { toast.error("Informe o motivo para excluir nota já recebida, com ocorrência ou com movimentação"); return; }
    setRemovendo(true);
    try {
      const { data: total, error } = await supabase.rpc("excluir_notas_entrada", { _carga: id, _notas: removeIds, _motivo: motivo });
      if (error) throw error;
      toast.success(`${total ?? removeIds.length} nota(s) excluída(s) da carga`);
      const deleted = new Set(removeIds);
      setSelNotas(current => new Set([...current].filter(nid => !deleted.has(nid))));
      setRemoveIds([]);
      setRemoveMotivo("");
      refresh();
      // The note may have left a load, a planning, a delivery or a charge: refresh everything that showed it.
      qc.invalidateQueries();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível excluir as notas"); }
    finally { setRemovendo(false); }
  }

  const acoes = (n: any) => canWrite && !inativa && <div className="flex items-center gap-2 justify-end">
    <Button variant="ghost" size="sm" aria-label={`Editar nota ${n.numero}`} onClick={() => setEditingNote(n)}>Editar nota</Button>
    <Button variant="ghost" size="sm" title="Registrar Ocorrência" onClick={() => setOcNota(n)} className="text-warning-tint-foreground"><AlertTriangle className="h-3.5 w-3.5" />Ocorrência</Button>
    {<Button variant="ghost" size="icon" title="Excluir nota" aria-label={`Excluir nota ${n.numero}`} onClick={() => setRemoveIds([n.id])} className="text-destructive-ink h-8 w-8"><Trash2 className="h-4 w-4" /></Button>}
  </div>;

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !importando && !removendo) onClose(); }}>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-auto" onInteractOutside={(e) => e.preventDefault()} onFocusOutside={(e) => e.preventDefault()} onPointerDownOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => { if (importando) e.preventDefault(); }}>
        {importando && <div role="status" className="absolute inset-0 z-50 flex items-center justify-center bg-background/80 text-sm font-semibold">Importando XMLs, aguarde…</div>}
        <DialogHeader><DialogTitle>Carga de entrada {data?.numero_transporte || ""} {data && <StatusBadge className={STATUS_COLOR[data.status]}>{ENTRADA_STATUS_LABEL[data.status]}</StatusBadge>}</DialogTitle></DialogHeader>
        {data && <>
          <LoadStateInfo load={data} />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
            <div><span className="text-muted-foreground">Transportadora:</span> {data.transportadora || "—"}</div>
            <div><span className="text-muted-foreground">Fornecedor:</span> {supplierLabelFromNotes(data.fornecedor, notas, supplierName) || "—"}</div>
            <div><span className="text-muted-foreground">Motorista:</span> {data.motorista || "—"} {data.placa && `• ${data.placa}`}</div>
            <div><span className="text-muted-foreground">Previsão:</span> {fmtDate(data.previsao_chegada && data.previsao_chegada + "T12:00")}</div>
            {data.data_chegada && <div className="col-span-2"><span className="text-muted-foreground">Recebida em:</span> {fmtDateTime(data.data_chegada)} por {data.recebido_por_nome || "—"}</div>}
            {data.obs_recebimento && <div className="col-span-2"><span className="text-muted-foreground">Obs. recebimento:</span> {data.obs_recebimento}</div>}
          </div>
          <div className="flex flex-wrap gap-4 rounded-md border bg-muted px-3 py-2 text-sm">
            <span>Notas <b>{t.notas}</b></span><span>Peso <b>{fmtNum(t.peso, 2)} kg</b></span>
            <span>Volumes <b>{fmtNum(t.volumes)}</b></span><span>Valor <b>{fmtBRL(t.valor)}</b></span>
          </div>
          <Tabs defaultValue="notas" className="min-w-0">
          <div className="overflow-x-auto"><TabsList className="w-max"><TabsTrigger value="notas">Notas Fiscais</TabsTrigger><TabsTrigger value="ocorrencias">Ocorrências</TabsTrigger><TabsTrigger value="recibo">Recibo de Descarga</TabsTrigger><TabsTrigger value="historico">Histórico</TabsTrigger></TabsList></div>
          <TabsContent value="notas" className="space-y-3">
          {resultado && <div role="alert" className="rounded-md border bg-muted p-3 text-sm space-y-1">
            <div className="flex items-center justify-between"><b>Resultado da importação: {resultado.importadas} nota(s) importada(s)</b><Button size="sm" variant="ghost" onClick={() => setResultado(null)}>Fechar aviso</Button></div>
            {resultado.erros.length > 0 ? <><p className="text-destructive-ink">{resultado.erros.length} arquivo(s) rejeitado(s):</p><ul className="list-disc pl-5 max-h-60 overflow-auto">{resultado.erros.map((e, i) => <li key={i}>{e}</li>)}</ul></> : <p className="text-muted-foreground">Nenhum arquivo rejeitado.</p>}
          </div>}
          {canWrite && <div className="flex flex-wrap gap-2">
            <input ref={xmlRef} type="file" accept=".xml" multiple className="hidden" onChange={(e) => { if (e.target.files) importar(e.target.files); e.target.value = ""; }} />
            {podeAdicionar && data.status === "recebida" && <DropdownMenu>
              <DropdownMenuTrigger asChild><Button size="sm" variant="outline" disabled={importando}><Plus className="h-4 w-4 mr-1" />Adicionar notas<ChevronDown className="h-4 w-4 ml-1" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => { importMode.current = "individual"; xmlRef.current?.click(); }}>Importar XML individual</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => { importMode.current = "agrupada"; xmlRef.current?.click(); }}>Importar XML agrupado por cliente</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setOpenManual(true)}>Manual</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>}
            {cte.element}
            {podeAdicionar && <MeuDanfeDialog allowGrouping startScan={lerCodigos} open={openChave} onOpenChange={setOpenChave} onImport={async (files, agrupado = false) => { importMode.current = agrupado ? "agrupada" : "individual"; await importar(files); }} />}
            {((podeAdicionar && data.status !== "recebida") || cte.allowed) && <DropdownMenu>
              <DropdownMenuTrigger asChild><Button size="sm" variant="outline" disabled={importando || cte.busy}><Upload className="h-4 w-4 mr-1" />Importar<ChevronDown className="h-4 w-4 ml-1" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent>
                {podeAdicionar && data.status !== "recebida" && <>
                  <DropdownMenuItem onSelect={() => { importMode.current = "agrupada"; xmlRef.current?.click(); }}>XML agrupado por cliente</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => { importMode.current = "individual"; xmlRef.current?.click(); }}>XML individual</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setOpenManual(true)}>Manual</DropdownMenuItem>
                </>}
                {podeAdicionar && <DropdownMenuItem onSelect={() => { setLerCodigos(false); setOpenChave(true); }}>Por chave de acesso</DropdownMenuItem>}
                {podeAdicionar && <DropdownMenuItem onSelect={() => { setLerCodigos(true); setOpenChave(true); }}>Ler códigos de barras (câmera)</DropdownMenuItem>}
                {cte.allowed && <DropdownMenuItem onSelect={cte.open}>CT-e (XML)</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>}
            {!inativa && <Button size="sm" variant="outline" onClick={() => onEdit(data)}>Editar dados</Button>}
            <LoadLifecycleActions id={id} kind="entrada" state={data.situacao} onDone={refresh} />
            {podeAdicionar && notas.some((n) => !n.recebida) && <Button size="sm" className="ml-auto" onClick={() => setConfirmar(true)}><CheckCircle2 className="h-4 w-4 mr-1" />{data.data_chegada ? "Confirmar novas notas" : "Confirmar Chegada"}</Button>}
          </div>}
          <div className="flex flex-wrap gap-2">
            {canFinance && <DropdownMenu><DropdownMenuTrigger asChild><Button size="sm" variant="outline" className="h-8"><Calculator className="h-4 w-4 mr-1" />Consultar Frete <ChevronDown className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent>
              <DropdownMenuItem disabled={!notas.length} onSelect={() => setFreteNotas(notas)}>Carga de entrada completa</DropdownMenuItem>
              <DropdownMenuItem disabled={!selNotas.size} onSelect={() => setFreteNotas(notas.filter(n => selNotas.has(n.id)))}>Somente notas selecionadas ({selNotas.size})</DropdownMenuItem>
            </DropdownMenuContent></DropdownMenu>}
            <Button size="sm" variant="outline" className="h-8" disabled={!notas.length || gerandoPicklist} onClick={gerarPicklist}><ClipboardList className="h-4 w-4 mr-1" />Gerar Picklist</Button>
            <LoadProductSearch notas={notas} loadLabel={String(data?.numero_transporte || id)} />
            <Button size="sm" variant="outline" className="h-8" disabled={!notas.length} onClick={() => setSobraFalta(true)}><PackageSearch className="h-4 w-4 mr-1" />Sobra e falta</Button>
            {canWrite && !inativa && <DropdownMenu><DropdownMenuTrigger asChild><Button size="sm" variant="outline" className="h-8" disabled={!notas.length || agrupando}><Layers className="h-4 w-4 mr-1" />Agrupar notas <ChevronDown className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent>
              <DropdownMenuItem disabled={selecionadas.length < 2} onSelect={() => alterarGrupo("agrupar")}>Agrupar selecionadas ({selecionadas.length})</DropdownMenuItem>
              <DropdownMenuItem disabled={!selecionadas.some(n => n.grupo_importacao)} onSelect={() => alterarGrupo("desagrupar")}>Desagrupar selecionadas ({selecionadas.filter(n => n.grupo_importacao).length})</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => alterarGrupo("cliente")}>Agrupar todas por cliente</DropdownMenuItem>
            </DropdownMenuContent></DropdownMenu>}
            {canWrite && !inativa && <Button size="sm" variant="outline" className="h-8 text-destructive-ink" title={inboundDeleteError(selecionadas) ?? "Excluir as notas selecionadas; antes de confirmar, o sistema mostra o que será excluído junto"} disabled={!!inboundDeleteError(selecionadas) || agrupando || removendo || importando} onClick={() => setRemoveIds(selecionadas.map(n => n.id))}><Trash2 className="h-4 w-4 mr-1" />Excluir notas selecionadas{selecionadas.length ? ` (${selecionadas.length})` : ""}</Button>}
            <DropdownMenu><DropdownMenuTrigger asChild><Button size="sm" variant="outline" className="h-8">Visualização <ChevronDown className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent><DropdownMenuRadioGroup value={modo} onValueChange={value => { if(value === "individual" || value === "agrupada") setModo(value); }}><DropdownMenuRadioItem value="individual">Visualização Individual</DropdownMenuRadioItem><DropdownMenuRadioItem value="agrupada">Visualização Agrupada por Cliente</DropdownMenuRadioItem></DropdownMenuRadioGroup></DropdownMenuContent></DropdownMenu>
            {(hasActiveFilters(filters) || noteSort) && <Button size="sm" variant="ghost" className="h-8" onClick={() => navigate({ search: prev => ({ ...prev, [modo === "individual" ? "noteFilters" : "groupFilters"]: {}, [modo === "individual" ? "noteSort" : "groupSort"]: null }), replace: true })}>Limpar filtros</Button>}
            <span className="self-center text-xs text-muted-foreground">{modo === "individual" ? `${visibleNotes.length} de ${notas.length} notas` : `${visibleGroups.length} de ${grupos.length} grupos`}</span>
          </div>
          <div className="border rounded-md overflow-auto">
            {modo === "individual" ? <table className="table-erp">
              <thead><tr>{podeSelecionar && <th className="w-8"><Checkbox aria-label="Selecionar todas as notas filtradas" checked={visibleNotes.length > 0 && visibleNotes.every(n => selNotas.has(n.id))} onCheckedChange={value => { const next = new Set(selNotas); visibleNotes.forEach(n => value === true ? next.add(n.id) : next.delete(n.id)); setSelNotas(next); }} /></th>}{noteTh("numero", "Nº NF")}{noteTh("fornecedor", "Fornecedor")}{noteTh("cliente", "Cliente")}{noteTh("cidade", "Cidade/UF")}{noteTh("peso", "Peso", "text-right")}{noteTh("volumes", "Vol.", "text-right")}{noteTh("valor", "Valor", "text-right")}{noteTh("cte", "CT-e")}{noteTh("recebida", "Recebida")}<th></th></tr></thead>
              <tbody>
                {visibleNotes.map((n) => <tr key={n.id} className={occurrenceMap.has(n.id) ? "occurrence-row" : ""}>
                  {podeSelecionar && <td><Checkbox aria-label={`Selecionar NF ${n.numero}`} checked={selNotas.has(n.id)} onCheckedChange={value => { const next = new Set(selNotas); if (value === true) next.add(n.id); else next.delete(n.id); setSelNotas(next); }} /></td>}
                  <td className="font-mono"><NotaLink id={n.id} numero={n.numero} /><OcorrenciaBadge nota={n} />{n.grupo_importacao && <span title="Nota agrupada com outras do mesmo cliente" className="ml-1 rounded bg-muted px-1 text-[10px] font-sans text-muted-foreground">agrupada</span>}</td><td>{supplierName(n.fornecedor, n.cnpj_emissor)}</td><td title={n.cliente}>{alias(n.cliente, n.cnpj_destinatario)}</td><td>{n.cidade}{n.uf && `/${n.uf}`}</td>
                  <td className="text-right">{fmtNum(n.peso, 2)}</td><td className="text-right">{n.volumes}</td><td className="text-right">{fmtBRL(n.valor)}</td>
                  <td className="font-mono">{docLabel(noteDocs.get(n.id)) || "—"}</td>
                  <td>{n.recebida ? "Sim" : "Não"}</td>
                  <td>{acoes(n)}</td>
                </tr>)}
                {notas.length === 0 && <tr><td colSpan={podeSelecionar ? 11 : 10} className="text-center text-muted-foreground py-6">Importe os XMLs ou adicione uma nota manual</td></tr>}
                {notas.length > 0 && visibleNotes.length === 0 && <tr><td colSpan={podeSelecionar ? 11 : 10} className="text-center text-muted-foreground py-6">Nenhuma nota corresponde aos filtros</td></tr>}
              </tbody>
            </table> : <table className="table-erp">
              <thead><tr><th></th>{podeSelecionar && <th></th>}{noteTh("cliente", "Cliente / destinatário")}{noteTh("cnpj", "CNPJ")}{noteTh("cidade", "Cidade/UF")}{noteTh("notas", "Notas", "text-right")}{noteTh("numero", "Nº das NFs")}{noteTh("peso", "Peso", "text-right")}{noteTh("volumes", "Vol.", "text-right")}{noteTh("valor", "Valor", "text-right")}{noteTh("cte", "CT-e")}</tr></thead>
              <tbody>
                {visibleGroups.map((g) => { const aberto = abertos.has(g.k); const f = g.ns[0]; return [
                  <tr key={g.k} className={`cursor-pointer ${g.ns.some(n=>occurrenceMap.has(n.id))?"occurrence-row":""}`} onClick={() => { const s = new Set(abertos); aberto ? s.delete(g.k) : s.add(g.k); setAbertos(s); }}>
                    <td>{aberto ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</td>
                    {podeSelecionar && <td onClick={event => event.stopPropagation()}><Checkbox aria-label={`Selecionar grupo ${f.cliente}`} checked={g.ns.every(n => selNotas.has(n.id))} onCheckedChange={value => { const next = new Set(selNotas); g.ns.forEach(n => value === true ? next.add(n.id) : next.delete(n.id)); setSelNotas(next); }} /></td>}
                    <td className="font-semibold">{alias(f.cliente, f.cnpj_destinatario)}<OcorrenciaGrupoBadge notas={g.ns} /></td><td className="font-mono">{f.cnpj_destinatario || "—"}</td><td>{f.cidade}{f.uf && `/${f.uf}`}</td>
                    <td className="text-right">{g.t.notas}</td><td className="font-mono text-xs">{g.ns.map((n) => n.numero).join(", ")}</td>
                    <td className="text-right">{fmtNum(g.t.peso, 2)}</td><td className="text-right">{fmtNum(g.t.volumes)}</td><td className="text-right">{fmtBRL(g.t.valor)}</td>
                    <td className="font-mono">{[...new Set(g.ns.map((n) => docLabel(noteDocs.get(n.id))).filter(Boolean))].join(", ") || "—"}</td>
                  </tr>,
                  aberto && <tr key={g.k + "-x"}><td></td>{podeSelecionar && <td></td>}<td colSpan={9} className="p-0">
                    <table className="table-erp"><thead><tr>{podeSelecionar && <th></th>}<th>Nº NF</th><th>Chave de acesso</th><th>Fornecedor</th><th>Cliente</th><th>Cidade</th><th className="text-right">Peso</th><th className="text-right">Vol.</th><th className="text-right">Valor</th><th>CT-e</th><th></th></tr></thead>
                      <tbody>{g.ns.map((n) => <tr key={n.id} className={occurrenceMap.has(n.id)?"occurrence-row":""}>
                        {podeSelecionar && <td><Checkbox aria-label={`Selecionar NF ${n.numero}`} checked={selNotas.has(n.id)} onCheckedChange={value => { const next = new Set(selNotas); if (value === true) next.add(n.id); else next.delete(n.id); setSelNotas(next); }} /></td>}
                        <td className="font-mono"><NotaLink id={n.id} numero={n.numero} /><OcorrenciaBadge nota={n} /></td><td className="font-mono text-[10px]">{n.chave_nfe || "—"}</td><td>{supplierName(n.fornecedor, n.cnpj_emissor)}</td><td title={n.cliente}>{alias(n.cliente, n.cnpj_destinatario)}</td>
                        <td>{n.cidade}</td><td className="text-right">{fmtNum(n.peso, 2)}</td><td className="text-right">{n.volumes}</td><td className="text-right">{fmtBRL(n.valor)}</td><td className="font-mono">{docLabel(noteDocs.get(n.id)) || "—"}</td><td>{acoes(n)}</td>
                      </tr>)}</tbody></table>
                  </td></tr>,
                ]; })}
                {notas.length === 0 && <tr><td colSpan={podeSelecionar ? 11 : 10} className="text-center text-muted-foreground py-6">Importe os XMLs ou adicione uma nota manual</td></tr>}
                {notas.length > 0 && visibleGroups.length === 0 && <tr><td colSpan={podeSelecionar ? 11 : 10} className="text-center text-muted-foreground py-6">Nenhum grupo corresponde aos filtros</td></tr>}
              </tbody>
            </table>}
          </div>
          </TabsContent>
          <TabsContent value="ocorrencias"><ReceivingOccurrenceDocuments load={data} notes={notas} readOnly={!!inativa} /></TabsContent>
          <TabsContent value="recibo"><ReceivingDocuments load={data} notes={notas} kind="recibo" readOnly={!!inativa} /></TabsContent>
          <TabsContent value="historico"><ReceivingHistory loadId={id} notes={notas} /></TabsContent>
          </Tabs>
        </>}
        {sobraFalta && <SeparationCheck cargaId={id} loadLabel={String(data?.numero_transporte || id)} notas={notas} open onOpenChange={setSobraFalta} />}
        {freteNotas && <ConsultaFreteDialog open onOpenChange={open => { if (!open) setFreteNotas(null); }} notes={freteNotas} title={`Consulta de Frete — Carga de Entrada ${data?.numero_transporte ?? ""}`} />}
        {ocNota && <RegistrarOcorrencia nota={ocNota} transporte={data?.numero_transporte} cargaEntradaId={id} onClose={() => setOcNota(null)} />}
        {confirmar && data && <ConfirmarChegada carga={data} onClose={() => setConfirmar(false)} onDone={refresh} />}
        {openManual && podeAdicionar && <ManualNoteDialog cargaEntradaId={id} fornecedorInicial={data?.fornecedor || notas[0]?.fornecedor || ""} cnpjInicial={notas.find(n => n.fornecedor === (data?.fornecedor || notas[0]?.fornecedor))?.cnpj_emissor ?? ""} onClose={() => setOpenManual(false)} onSaved={refresh} />}
        {editingNote && <ManualNoteDialog editingNote={editingNote} cargaEntradaId={id} onClose={() => setEditingNote(null)} onSaved={() => { refresh(); ["finance-billing", "consulta-nota", "consulta-nota-extra", "agendamentos", "ocorrencias", "receiving-history"].forEach(key => qc.invalidateQueries({ queryKey: [key] })); }} />}
        {removeIds.length > 0 && <Dialog open onOpenChange={o => { if (!o && !removendo) { setRemoveIds([]); setRemoveMotivo(""); } }}><DialogContent><DialogHeader><DialogTitle>Excluir {removeIds.length === 1 ? "nota" : `${removeIds.length} notas`} da carga de entrada?</DialogTitle></DialogHeader><p className="text-sm">Carga {data?.numero_transporte}. A nota será excluída mesmo que já tenha sido recebida, esteja em planejamento, romaneio ou carga, já tenha sido entregue ou cobrada. A exclusão fica registrada no histórico e não pode ser desfeita.</p>{removePreview.isLoading && <p className="text-sm text-muted-foreground">Conferindo o que será excluído junto…</p>}{removePreview.isError && <p role="alert" className="text-sm text-destructive-ink">Não foi possível conferir o que será excluído junto. <button type="button" className="underline" onClick={() => removePreview.refetch()}>Tentar novamente</button></p>}{(removePreview.data ?? []).some(p => p.bloqueios.length > 0) && <div role="alert" className="border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive-ink"><p className="font-semibold">Não pode ser excluída:</p><ul className="list-disc pl-5">{(removePreview.data ?? []).filter(p => p.bloqueios.length > 0).map(p => <li key={p.id}>NF {p.numero}: {p.bloqueios.join("; ")}</li>)}</ul></div>}{(removePreview.data ?? []).some(p => p.avisos.length > 0) && <div role="status" aria-label="O que será excluído junto" className="max-h-56 overflow-y-auto border border-warning/40 bg-warning/15 p-2 text-sm text-warning-tint-foreground"><p className="font-semibold">Será excluído junto:</p><ul className="list-disc pl-5">{(removePreview.data ?? []).filter(p => p.avisos.length > 0).map(p => <li key={p.id} className="break-words">NF {p.numero}: {p.avisos.join("; ")}</li>)}</ul></div>}{removeIds.some(hasOccurrence) && <p role="alert" className="text-sm text-destructive-ink">As ocorrências destas notas serão excluídas junto e ficarão descritas no histórico da carga: NF {notas.filter(n => removeIds.includes(n.id) && hasOccurrence(n.id)).map(n => `${n.numero} (${allOccurrences.get(n.id)?.length ?? 0})`).join(", ")}</p>}<p className="text-sm break-words">NF: {notas.filter(n => removeIds.includes(n.id)).map(n => n.numero).join(", ")}</p>{removeNeedsReason && <div><Label htmlFor="motivo-exclusao-nota" className="text-[11px]">Motivo da exclusão (obrigatório para nota já recebida, com ocorrência ou com movimentação)</Label><Textarea id="motivo-exclusao-nota" rows={2} value={removeMotivo} onChange={e => setRemoveMotivo(e.target.value)} /></div>}<DialogFooter><Button variant="outline" disabled={removendo} onClick={() => { setRemoveIds([]); setRemoveMotivo(""); }}>Voltar</Button><Button variant="destructive" disabled={removendo || !removeReady || (removeNeedsReason && !removeMotivo.trim())} onClick={remover}>{removendo ? "Excluindo…" : "Confirmar exclusão"}</Button></DialogFooter></DialogContent></Dialog>}
      </DialogContent>
    </Dialog>
  );
}

function ConfirmarChegada({ carga, onClose, onDone }: { carga: any; onClose: () => void; onDone: () => void }) {
  const { user } = useAuth();
  const checklist = useReceivingChecklist(carga.id);
  const occurrences = useOcorrencias();
  const divergencia = hasReceivingDivergence(checklist.data?.dados as unknown as ReceivingData | undefined) || (carga.notas_fiscais ?? []).some((n: any) => (occurrences.get(n.id) ?? []).some(o => o.status !== "resolvida"));
  const [ciente, setCiente] = useState(false);
  const pendentes = (carga.notas_fiscais ?? []).filter((n: any) => !n.recebida);
  const agora = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const [quando, setQuando] = useState(agora);
  const [obs, setObs] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set(pendentes.map((n: any) => n.id)));
  const mut = useMutation({
    mutationFn: async () => {
      if (divergencia && !ciente) throw new Error("Confirme a conferência das divergências antes de receber");
      const { data, error } = await supabase.rpc("confirmar_chegada", {
        _carga: carga.id, _quando: new Date(quando).toISOString(), _obs: [obs, divergencia ? "Recebimento autorizado após conferência das divergências e ocorrências registradas." : ""].filter(Boolean).join("\n") || null, _notas: Array.from(sel),
      } as any);
      if (error) throw error;
      return data as unknown as string;
    },
    onSuccess: (st) => { toast.success(`Chegada confirmada — ${ENTRADA_STATUS_LABEL[st] ?? st}. Notas disponíveis no depósito.`); onDone(); onClose(); },
    onError: (e: any) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Confirmar chegada</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <F label="Data e horário do recebimento"><Input type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} /></F>
          <F label="Responsável"><Input value={user?.email ?? ""} disabled /></F>
          <F label="Observações"><Textarea rows={2} value={obs} onChange={(e) => setObs(e.target.value)} /></F>
          {checklist.isPending && <p className="text-xs">Verificando checklist...</p>}
          {checklist.error && <p role="alert" className="text-destructive-ink text-sm">Não foi possível verificar o checklist. Tente novamente.</p>}
          {divergencia && <label className="flex items-start gap-2 border border-warning/40 bg-warning/10 p-3 text-sm"><Checkbox aria-label="Confirmar recebimento com divergências" checked={ciente} onCheckedChange={v => setCiente(v === true)} /><span>Conferi as divergências e ocorrências registradas e autorizo o recebimento das notas selecionadas.</span></label>}
          <div>
            <Label className="text-[11px]">Notas recebidas ({sel.size} de {pendentes.length}) — desmarque as que não chegaram</Label>
            <div className="max-h-48 overflow-auto border rounded mt-1">
              {pendentes.map((n: any) => <label key={n.id} className="flex items-center gap-2 px-2 py-1 text-sm border-b last:border-0">
                <input type="checkbox" checked={sel.has(n.id)} onChange={() => { const s = new Set(sel); s.has(n.id) ? s.delete(n.id) : s.add(n.id); setSel(s); }} />
                NF {n.numero} — {n.cliente} — {fmtNum(n.peso, 2)} kg
              </label>)}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button disabled={mut.isPending || sel.size === 0 || !quando || checklist.isPending || !!checklist.error || (divergencia && !ciente)} onClick={() => mut.mutate()}>Confirmar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
