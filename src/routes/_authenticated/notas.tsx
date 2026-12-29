import { useSupplierNames } from "@/hooks/useSupplierNames";
import { pageHead } from "@/lib/page-head";
import { OcorrenciaBadge, useOcorrencias } from "@/components/Ocorrencias";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel, DropdownMenuCheckboxItem,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { DepositoTabs } from "@/components/DepositoTabs";
import { AG_STATUS_LABEL } from "@/lib/agenda";
import { StatusBadge } from "@/components/StatusBadge";
import { NOTA_STATUS_LABEL, NOTA_STATUS_COLOR, fmtKg, fmtNum, fmtDate, fmtBRL } from "@/lib/format";
import { lerXmls } from "@/lib/nfe-import";
import { MeuDanfeDialog } from "@/components/MeuDanfe";
import { occurrenceState } from "@/lib/occurrence-rules";
import { importGroupKey } from "@/lib/nfe-rules";
import { EM_PLANEJAMENTO_LABEL, isEmPlanejamento, sortNotasFluxo } from "@/lib/default-order";
import { fitOneLine, groupedNumberWidth } from "@/lib/print-fit";
import { totalsRowHtml } from "@/lib/print-report";
import { useClientAliases } from "@/hooks/useClientAliases";
import { CargaLink } from "@/components/Consulta";
import { ConsultaFreteDialog } from "@/components/FreightConsultation";
import { addColumnSort, EMPTY_VALUE, sortLevels, type ColSort } from "@/lib/column-filters";
import { canAddNotesToOutboundLoad, canOfficeDeliverNote, notesRemovableFromOutboundLoad } from "@/lib/load-lifecycle";
import { FilterPopover } from "@/components/ColumnFilter";
import { useAuth } from "@/hooks/useAuth";
import { BaixaDiretaDialog } from "@/components/BaixaDiretaDialog";
import { GerarCargaDialog } from "@/components/GerarCargaDialog";
import { PlanejarButton } from "@/components/Planning";
import { noteArea, visibleInDeposito } from "@/lib/operational-area";
import { noteStatusClass, noteStatusLabel } from "@/lib/refusal";
import { useRancheiroCnpjs } from "@/hooks/useRancheiroCnpjs";
import { Link } from "@tanstack/react-router";
import { RotaEntregaDialog } from "@/components/RotaEntregaDialog";
import { toast } from "sonner";
import { classificarPrazo, hojeTeresina, permanencia, PRAZO_CLASS, PRAZO_LABEL, type Prazo } from "@/lib/deadline-rules";
import { useCteImport, useNoteDocs } from "@/components/CteImport";
import { PrintColumnsDialog, usePrintColumns } from "@/components/PrintColumns";
import { docLabel } from "@/lib/cte-import";
import { AlertTriangle, CalendarClock, ListChecks, Truck, PackageX, Calculator } from "lucide-react";
import { Upload, Plus, PackagePlus, X, ArrowUp, ArrowDown, Filter, FileDown, ChevronDown, Trash2, CalendarCog, Search, EyeOff, Columns3, Printer, CheckCircle2 } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import * as XLSX from "xlsx";
import { z } from "zod";

const searchSchema = z.object({ q: z.string().optional() }).optional();

export const Route = createFileRoute("/_authenticated/notas")({
  head: () => pageHead("Notas Fiscais / Depósito", "Controle operacional de notas fiscais recebidas."),
  component: NotasPage,
  validateSearch: searchSchema,
});

type EditType = "date" | "text" | "number" | "int" | "bool";
interface ColDef {
  key: string; label: string; width: number; align?: "right";
  get: (n: any) => string | number;
  render?: (n: any) => React.ReactNode;
  edit?: { field: string; type: EditType };
  options?: boolean;
}

/** Display name for the client column: registered alias by CNPJ, original XML name otherwise (set by the page each render). */
let displayClient = (n: any): string => n.cliente ?? "";
const COLS: ColDef[] = [
  { key: "data_chegada", label: "Recebimento", width: 120, get: (n) => n.data_chegada ?? "", render: (n) => <span title={permanencia(n.data_chegada, hojeTeresina())}>{fmtDate(n.data_chegada ? n.data_chegada + "T12:00:00" : null)} <span className="text-[10px] text-muted-foreground">· {permanencia(n.data_chegada, hojeTeresina()).replace("Recebida hoje", "hoje").replace(/ dias? no depósito/, "d").replace("Sem data de recebimento", "")}</span></span>, edit: { field: "data_chegada", type: "date" } },
  { key: "transporte", label: "Transporte", width: 130, options: true, get: (n) => n.entrada?.numero_transporte ?? "", render: (n) => n.entrada?.numero_transporte || "—" },
  { key: "transportadora", label: "Transportadora", width: 180, options: true, get: (n) => n.entrada?.transportadora ?? "", render: (n) => <span className="block truncate" title={n.entrada?.transportadora}>{n.entrada?.transportadora || "—"}</span> },
  { key: "numero", label: "Nº NF", width: 110, get: (n) => (n.numeros_agrupados?.length ? n.numeros_agrupados.join(", ") : n.numero) },
  { key: "fornecedor", label: "Fornecedor", width: 180, get: (n) => n.fornecedor ?? "", options: true },
  { key: "cliente", label: "Cliente", width: 200, get: (n) => displayClient(n), render: (n) => <span title={n.cliente}>{displayClient(n)}</span>, edit: { field: "cliente", type: "text" } },
  { key: "cidade", label: "Cidade", width: 140, get: (n) => n.cidade ?? "", options: true, edit: { field: "cidade", type: "text" } },
  { key: "uf", label: "UF", width: 50, get: (n) => n.uf ?? "", edit: { field: "uf", type: "text" } },
  { key: "peso", label: "Peso (kg)", width: 110, align: "right", get: (n) => Number(n.peso ?? 0), render: (n) => fmtNum(n.peso, 2), edit: { field: "peso", type: "number" } },
  { key: "volumes", label: "Volumes", width: 80, align: "right", get: (n) => Number(n.volumes ?? 0), edit: { field: "volumes", type: "int" } },
  { key: "valor", label: "Valor NF", width: 120, align: "right", get: (n) => Number(n.valor ?? 0), render: (n) => fmtBRL(n.valor) },
  { key: "cte", label: "CT-e", width: 110, options: true, get: (n) => n.doc_transporte ?? "", render: (n) => n.doc_transporte ? <span className="font-mono" title="Documento de transporte informado nesta nota">{n.doc_transporte}</span> : "—" },
  { key: "previsao_entrega", label: "Previsão entrega", width: 170, get: (n) => n.previsao_entrega ?? "9999-12-31",
    render: (n) => { const c = classificarPrazo(n.previsao_entrega, hojeTeresina());
      const a = Array.isArray(n.agendamentos) ? n.agendamentos[0] : n.agendamentos;
      const diverge = n.previsao_entrega && a?.status === "confirmado" && a.data_agendada && n.previsao_entrega > a.data_agendada;
      return <span className={PRAZO_CLASS[c.prazo]} title={c.texto}>
        {n.previsao_entrega ? `${fmtDate(n.previsao_entrega + "T12:00:00")} · ` : ""}{c.texto === "No prazo" ? `${c.dias}d` : c.texto}
        {diverge && <AlertTriangle aria-label="Previsão depois do agendamento confirmado" className="inline h-3 w-3 ml-1 text-destructive-ink" />}</span>; } },
  { key: "status", label: "Status", width: 110, get: (n) => isEmPlanejamento(n) ? EM_PLANEJAMENTO_LABEL : noteStatusLabel(n), options: true, render: (n) => isEmPlanejamento(n) ? <StatusBadge className="bg-primary/10 text-primary border-primary/30">{EM_PLANEJAMENTO_LABEL}</StatusBadge> : <StatusBadge className={noteStatusClass(n)}>{noteStatusLabel(n)}</StatusBadge> },
  { key: "carga", label: "Carga", width: 100, options: true, get: (n) => n.cargas?.numero ? `#${n.cargas.numero}` : "", render: (n) => n.cargas?.numero ? <CargaLink id={n.carga_id} numero={n.cargas.numero} /> : "—" },
  { key: "planejamento", label: "Planejamento", width: 120, options: true, get: (n) => n.planejamento?.numero ? `Plan. ${n.planejamento.numero}` : "",
    render: (n) => n.planejamento?.numero ? <Link to="/cargas" search={{ aba: "planejamentos", p: n.planejamento_id }} className="underline decoration-dotted underline-offset-2 hover:text-primary" title="Nota reservada neste planejamento">Plan. {n.planejamento.numero}</Link> : "—" },
  { key: "agendamento", label: "Agendamento", width: 150, options: true,
    get: (n) => { const a = Array.isArray(n.agendamentos) ? n.agendamentos[0] : n.agendamentos;
      return a ? `${AG_STATUS_LABEL[a.status]}${a.data_agendada ? " " + a.data_agendada.split("-").reverse().join("/") : ""}` : n.agendamento ? "Sim" : "Não"; },
    render: (n) => { const a = Array.isArray(n.agendamentos) ? n.agendamentos[0] : n.agendamentos;
      if (!a) return n.agendamento ? "Sim" : "—";
      const pend = a.status === "nao_solicitado" || a.status === "solicitado" || a.status === "aguardando_confirmacao";
      return <StatusBadge className={pend ? "bg-warning/15 text-warning-tint-foreground border-warning/40" : "bg-info/15 text-info border-info/30"}>
        {AG_STATUS_LABEL[a.status]}{a.data_agendada ? ` ${a.data_agendada.split("-").reverse().join("/")}` : ""}</StatusBadge>; } },
  { key: "motorista", label: "Motorista", width: 140, get: (n) => n.cargas?.motoristas?.nome ?? "", options: true },
  { key: "observacoes", label: "Observações", width: 200, get: (n) => n.observacoes ?? "", edit: { field: "observacoes", type: "text" } },
];
const COL_MAP = Object.fromEntries(COLS.map((c) => [c.key, c]));
const PAGE = 100;
interface View { order: string[]; hidden: string[]; widths: Record<string, number> }
const DEFAULT_VIEW: View = { order: COLS.map((c) => c.key), hidden: [], widths: {} };

function NotasPage() {
  const { canWrite, canFinance, user } = useAuth();
  const alias = useClientAliases();
  const supplierName = useSupplierNames();
  const localCols = COLS.map(c => c.key === "fornecedor" ? { ...c, get: (n: any) => supplierName(n.fornecedor, n.cnpj_emissor) } : c);
  const colMap = Object.fromEntries(localCols.map(c => [c.key, c]));
  displayClient = (n: any) => alias(n.cliente, n.cnpj_destinatario);
  const { q } = Route.useSearch() ?? {};
  const qc = useQueryClient();
  const [modoXml, setModoXml] = useState<"individual" | "agrupada">("agrupada");
  const [mostrarTodas, setMostrarTodas] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [importando, setImportando] = useState(false);
  const [resultadoXml, setResultadoXml] = useState<{ importadas: number; erros: string[] } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [baixaNota, setBaixaNota] = useState<any>(null);
  const [rotaOpen, setRotaOpen] = useState(false);
  const [freteOpen, setFreteOpen] = useState(false);
  const [openManual, setOpenManual] = useState(false);
  const [openCarga, setOpenCarga] = useState(false);
  const [openRetirar, setOpenRetirar] = useState(false);
  const [openBulkDate, setOpenBulkDate] = useState(false);
  const [openBulkDelete, setOpenBulkDelete] = useState(false);
  const [bulkDate, setBulkDate] = useState("");
  const [prazoFiltro, setPrazoFiltro] = useState<Prazo | null>(null);
  const [openPrev, setOpenPrev] = useState(false);
  const [prevData, setPrevData] = useState("");
  const [prevObs, setPrevObs] = useState("");
  const [hoje, setHoje] = useState(() => hojeTeresina());
  useEffect(() => { const t = setInterval(() => setHoje(hojeTeresina()), 60000); return () => clearInterval(t); }, []);
  const [sort, setSort] = useState<ColSort>(null);
  const sortKey = sort?.key ?? "fluxo";
  const sortDir = sort?.dir ?? "asc";
  const [filters, setFilters] = useState<Record<string, string[]>>({});
  const [busca, setBusca] = useState(q ?? "");
  const pesquisando = !!busca.trim();
  const [page, setPage] = useState(0);
  const [view, setView] = useState<View>(DEFAULT_VIEW);
  const [editing, setEditing] = useState<{ id: string; key: string } | null>(null);
  const [active, setActive] = useState<{ id: string; key: string } | null>(null);
  const dragCol = useRef<string | null>(null);
  const viewKey = `notas-view-${user?.id ?? "anon"}`;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(viewKey);
      if (raw) {
        const v = JSON.parse(raw) as View;
        const saved = v.order.filter((k) => colMap[k]);
        const order = [...saved, ...localCols.map((c) => c.key).filter((k) => !saved.includes(k))];
        const place = (key: string, after: string) => {
          const at = order.indexOf(after);
          order.splice(order.indexOf(key), 1);
          order.splice(at < 0 ? order.length : order.indexOf(after) + 1, 0, key);
        };
        place("transporte", "data_chegada");
        place("carga", "status");
        place("planejamento", "carga");
        if (!saved.includes("cte")) place("cte", "valor");
        setView({ order, hidden: v.hidden ?? [], widths: v.widths ?? {} });
      }
    } catch { /* ignore */ }
  }, [viewKey]);
  const saveView = (v: View) => { setView(v); localStorage.setItem(viewKey, JSON.stringify(v)); };
  const cols = view.order.filter((k) => !view.hidden.includes(k)).map((k) => colMap[k]);

  const occurrenceMap = useOcorrencias();
  const noteDocs = useNoteDocs();
  const cte = useCteImport();
  const [openChave, setOpenChave] = useState(false);
  const printCols = usePrintColumns("notas", view.order.flatMap((k) => colMap[k] ? [{ key: k, label: colMap[k].label }] : []), cols.map((c) => c.key));
  const { data: fiscalNotes = [] } = useQuery({
    queryKey: ["notas", "deposito", pesquisando],
    queryFn: async () => {
      const all: any[] = [];
      for (let from = 0; ; from += 1000) {
        let query = supabase
          .from("notas_fiscais")
          .select("*, cargas:carga_id(numero, status, situacao, motoristas:motorista_id(nome)), agendamentos(status, data_agendada), entrada:carga_entrada_id(transportadora, numero_transporte), planejamento:planejamento_id(numero)")
          .eq("recebida", true)
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, from + 999);
        if (!pesquisando) query = query.neq("status", "entregue").or("status.neq.devolvida,refatura.eq.aguardando");
        const { data, error } = await query;
        if (error) throw error;
        all.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      return all;
    },
  });

  const rancheiro = useRancheiroCnpjs();
  /** Depósito shows general suppliers by default; "Mostrar todas" also includes scheduling notes (same records, no copies). */
  const agendamentoCount = useMemo(() => fiscalNotes.filter((n) => noteArea(n, rancheiro) === "agendamentos").length, [fiscalNotes, rancheiro]);
  const notas = useMemo(() => fiscalNotes.filter((n) => visibleInDeposito(n, rancheiro, mostrarTodas, busca)).map(n => ({ ...n, ocorrencia_estado: occurrenceState(occurrenceMap.get(n.id)), doc_transporte: docLabel(noteDocs.get(n.id)) })), [fiscalNotes, occurrenceMap, rancheiro, noteDocs, mostrarTodas, busca]);
  const foraDoDeposito = fiscalNotes.length - notas.length;

  const cellValue = (n: any, k: string) => String(colMap[k]?.get(n) ?? "").trim() || EMPTY_VALUE;
  const matchesColumnFilter = (n: any, k: string, vals: string[]) => {
    if (!vals?.length || !colMap[k]) return true;
    if (k === "ocorrencias" && vals.includes("Histórico de ocorrência") && n.ocorrencia_estado !== "Sem ocorrência") return true;
    return vals.includes(cellValue(n, k));
  };
  const matchesSearch = (n: any, term: string) => !term || localCols.some((c) => String(c.get(n)).toLowerCase().includes(term));

  /** Quantas notas cada opção do filtro devolve: busca, prazo e demais filtros, sem o filtro da própria coluna. */
  const optionsFor = (k: string) => {
    const term = busca.trim().toLowerCase();
    const rows = notas.filter((n: any) => matchesSearch(n, term)
      && (!prazoFiltro || classificarPrazo(n.previsao_entrega, hoje).prazo === prazoFiltro)
      && Object.entries(filters).every(([fk, v]) => fk === k || matchesColumnFilter(n, fk, v)));
    const counts = new Map<string, number>();
    for (const n of rows) { const v = cellValue(n, k); counts.set(v, (counts.get(v) ?? 0) + 1); }
    for (const v of filters[k] ?? []) if (!counts.has(v)) counts.set(v, 0);
    return { total: rows.length, options: [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => a.value.localeCompare(b.value, "pt-BR", { numeric: true })) };
  };

  const baseFiltered = useMemo(() => {
    const term = busca.trim().toLowerCase();
    let rows = notas.filter((n: any) => matchesSearch(n, term)
      && Object.entries(filters).every(([k, v]) => matchesColumnFilter(n, k, v)));
    if (!sort) rows = sortNotasFluxo(rows);
    else {
      rows = [...rows].sort((a, b) => {
        for (const level of sortLevels(sort)) {
          const g = colMap[level.key]?.get;
          if (!g) continue;
          const va = g(a), vb = g(b);
          const difference = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "pt-BR", { numeric: true });
          if (difference && !Number.isNaN(difference)) return difference * (level.dir === "asc" ? 1 : -1);
        }
        return 0;
      });
    }
    return rows;
  }, [notas, filters, sort, busca, hoje, supplierName]);
  const prazoCount = useMemo(() => { const c: Record<Prazo, number> = { no_prazo: 0, proximo: 0, vencido: 0, sem_previsao: 0 };
    baseFiltered.forEach((n: any) => { c[classificarPrazo(n.previsao_entrega, hoje).prazo]++; }); return c; }, [baseFiltered, hoje]);
  const filtered = useMemo(() => prazoFiltro ? baseFiltered.filter((n: any) => classificarPrazo(n.previsao_entrega, hoje).prazo === prazoFiltro) : baseFiltered, [baseFiltered, prazoFiltro, hoje]);
  const salvarPrevisao = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("definir_previsao_entrega", { _ids: Array.from(selected), _data: prevData, _obs: prevObs });
      if (error) throw error; return data as number;
    },
    onSuccess: (n) => { toast.success(`Previsão salva em ${n} nota(s)`); setOpenPrev(false); setSelected(new Set()); qc.invalidateQueries({ queryKey: ["notas"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  useEffect(() => { setPage(0); }, [filters, busca, sort, prazoFiltro, mostrarTodas]);
  const pages = Math.max(1, Math.ceil((modoXml === "agrupada" ? new Set(filtered.map((n: any) => importGroupKey(n))).size : filtered.length) / PAGE));
  const pageRows = filtered.slice(page * PAGE, page * PAGE + PAGE);

  const sum = (rows: any[]) => rows.reduce(
    (a, n) => ({ peso: a.peso + Number(n.peso ?? 0), volumes: a.volumes + Number(n.volumes ?? 0), valor: a.valor + Number(n.valor ?? 0) }),
    { peso: 0, volumes: 0, valor: 0 });
  const totFiltro = useMemo(() => sum(filtered), [filtered]);
  const selectedNotes = notas.filter((n: any) => selected.has(n.id));
  const totSel = sum(selectedNotes);
  const cidadesSel = Array.from(new Set(selectedNotes.map((n: any) => `${n.cidade}${n.uf ? "/" + n.uf : ""}`).filter(Boolean)));
  const podeMontarCarga = canAddNotesToOutboundLoad(selectedNotes);
  const notasEmCargaAberta = notesRemovableFromOutboundLoad(selectedNotes);

  function toggle(id: string) {
    const next = new Set(selected);
    next.has(id) ? next.delete(id) : next.add(id);
    setSelected(next);
  }

  const updateCell = useMutation({
    mutationFn: async ({ n, col, raw }: { n: any; col: ColDef; raw: string | boolean }) => {
      const e = col.edit;
      if (!e) return false;
      let value: any = raw;
      if (e.type === "number") { value = Number(String(raw).replace(/\./g, "").replace(",", ".")); if (isNaN(value) || value < 0) throw new Error("Valor numérico inválido"); }
      if (e.type === "int") { value = parseInt(String(raw), 10); if (isNaN(value) || value < 0) throw new Error("Quantidade inválida"); }
      if (e.type === "date") { if (raw && !/^\d{4}-\d{2}-\d{2}$/.test(String(raw))) throw new Error("Data inválida"); value = raw || null; if (e.field === "data_chegada" && !value) throw new Error("Data de recebimento é obrigatória"); }
      if (e.type === "text") value = String(raw).trim();
      if (e.field === "uf") value = String(value).toUpperCase().slice(0, 2);
      const old = n[e.field];
      if (String(old ?? "") === String(value ?? "")) return false;
      const { error } = await supabase.from("notas_fiscais").update({ [e.field]: value } as any).eq("id", n.id);
      if (error) throw error;
      await supabase.from("historico").insert({
        entidade: "nota", entidade_id: n.id, acao: "edicao", user_id: user?.id,
        descricao: `NF ${n.numero} — ${col.label}: "${old ?? ""}" → "${value ?? ""}"`,
      });
      return true;
    },
    onSuccess: (changed) => { if (changed) qc.invalidateQueries({ queryKey: ["notas"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const bulkUpdateDate = useMutation({
    mutationFn: async ({ ids, data }: { ids: string[]; data: string }) => {
      const { error } = await supabase.from("notas_fiscais").update({ data_chegada: data }).in("id", ids);
      if (error) throw error;
      await supabase.from("historico").insert(ids.map((id) => ({ entidade: "nota", entidade_id: id, acao: "edicao", user_id: user?.id, descricao: `Recebimento alterado em lote para ${data}` })));
    },
    onSuccess: (_d, v) => {
      toast.success(`Data atualizada em ${v.ids.length} nota(s)`);
      qc.invalidateQueries({ queryKey: ["notas"] });
      setSelected(new Set()); setOpenBulkDate(false); setBulkDate("");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const bulkDelete = useMutation({
    mutationFn: async (ids: string[]) => {
      const { data, error } = await supabase.from("notas_fiscais").delete().in("id", ids).select("id");
      if (error) throw error;
      if ((data?.length ?? 0) < ids.length) throw new Error(`${ids.length - (data?.length ?? 0)} nota(s) não excluída(s): sem permissão`);
    },
    onSuccess: (_d, ids) => {
      toast.success(`${ids.length} nota(s) excluída(s)`);
      qc.invalidateQueries({ queryKey: ["notas"] });
      setSelected(new Set()); setOpenBulkDelete(false);
    },
    onError: (e: any) => toast.error(e.message),
  });

  async function importXml(files: FileList | File[], agrupado: boolean) {
    setImportando(true);
    try {
      const { ok, erros, nomes } = await lerXmls(files);
      const groups = new Map<string, string>();
      let importadas = 0;
      for (const p of ok) {
        const recipient = p.cnpj_destinatario.replace(/\D/g, "");
        if (agrupado && !recipient) { erros.push(`${nomes.get(p.chave_nfe)}: destinatário sem CNPJ/CPF; importe individualmente`); continue; }
        if (!groups.has(recipient)) groups.set(recipient, crypto.randomUUID());
        const { error } = await supabase.from("notas_fiscais").insert({
          ...p, origem: "xml", status: "disponivel", recebida_em: new Date().toISOString(), recebida_por: user?.id,
          grupo_importacao: agrupado ? groups.get(recipient) : null,
        });
        if (error) erros.push(`${nomes.get(p.chave_nfe)}: ${error.code === "23505" ? "NF já cadastrada; não foi duplicada" : error.message}`);
        else importadas++;
      }
      setModoXml(agrupado ? "agrupada" : "individual");
      setResultadoXml({ importadas, erros });
      if (importadas) toast.success(`${importadas} nota(s) importada(s)`); else if (erros.length) toast.error(erros[0]);
      qc.invalidateQueries({ queryKey: ["notas"] });
    } catch (e: any) { setResultadoXml({ importadas: 0, erros: [e?.message ?? "Falha ao ler os arquivos"] }); } finally { setImportando(false); }
  }

  async function importExcel(file: File) {
    const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
    const rows: any[] = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
    const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "");
    const pick = (r: any, ...names: string[]) => {
      for (const k of Object.keys(r)) if (names.includes(norm(k))) return r[k];
      return "";
    };
    const toDate = (v: any) => v instanceof Date ? v.toISOString().slice(0, 10)
      : /^\d{2}\/\d{2}\/\d{4}$/.test(String(v)) ? String(v).split("/").reverse().join("-")
      : /^\d{4}-\d{2}-\d{2}/.test(String(v)) ? String(v).slice(0, 10) : null;
    const toNum = (v: any) => typeof v === "number" ? v : Number(String(v).replace(/\./g, "").replace(",", ".")) || 0;
    const existentes = new Set(notas.map((n: any) => `${n.numero}|${n.fornecedor}`));
    const ins: any[] = []; let dup = 0, semNumero = 0;
    for (const r of rows) {
      const numero = String(pick(r, "nnf", "nf", "numero", "notafiscal", "nota")).trim();
      if (!numero) { semNumero++; continue; }
      const fornecedor = String(pick(r, "fornecedor", "emitente")).trim();
      if (existentes.has(`${numero}|${fornecedor}`)) { dup++; continue; }
      existentes.add(`${numero}|${fornecedor}`);
      ins.push({
        numero, fornecedor, cliente: String(pick(r, "cliente", "destinatario")).trim(),
        cidade: String(pick(r, "cidade")).trim(), uf: String(pick(r, "uf")).trim().toUpperCase().slice(0, 2) || null,
        peso: toNum(pick(r, "pesokg", "peso")), volumes: Math.round(toNum(pick(r, "volumes", "volume"))),
        valor: toNum(pick(r, "valornf", "valor", "valordanota")),
        data_chegada: toDate(pick(r, "datachegada", "recebimento", "datarecebimento")) ?? new Date().toISOString().slice(0, 10),
        data_limite: toDate(pick(r, "previsaoentrega", "previsao")),
        observacoes: String(pick(r, "observacoes", "obs")).trim() || null,
        origem: "planilha", status: "disponivel", recebida_em: new Date().toISOString(), recebida_por: user?.id,
      });
    }
    if (ins.length) {
      const { error } = await supabase.from("notas_fiscais").insert(ins);
      if (error) { toast.error(error.message); return; }
    }
    toast.success(`${ins.length} nota(s) importada(s)${dup ? ` • ${dup} já existiam` : ""}${semNumero ? ` • ${semNumero} sem número ignorada(s)` : ""}`);
    qc.invalidateQueries({ queryKey: ["notas"] });
  }

  const indivRef = useRef<HTMLInputElement>(null);
  const grupRef = useRef<HTMLInputElement>(null);
  const xlsRef = useRef<HTMLInputElement>(null);

  function exportExcel() {
    const rows = filtered.map((n: any) => Object.fromEntries(cols.map((c) => [c.label, c.get(n)])));
    const ws = XLSX.utils.json_to_sheet(rows);
    cols.forEach((c, column) => {
      if (c.key !== "peso" && c.key !== "valor") return;
      rows.forEach((_, row) => {
        const cell = ws[XLSX.utils.encode_cell({ c: column, r: row + 1 })];
        if (cell?.t === "n") cell.z = "#,##0.00";
      });
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Notas");
    XLSX.writeFile(wb, `notas-fiscais-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  function printTable() {
    // Printed columns are chosen in the window that opens before printing; without a choice they follow the columns shown on screen.
    const cols = printCols.selected.flatMap((k) => colMap[k] ? [colMap[k]] : []);
    const esc = (v: any) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" } as any)[c]);
    const fmt = (v: any) => typeof v === "number" ? v.toLocaleString("pt-BR") : v;
    const filtros = [busca.trim() && `Busca: ${busca.trim()}`, ...Object.entries(filters).filter(([, v]) => v.length).map(([k, v]) => `${colMap[k]?.label ?? k}: ${v.join(", ")}`)].filter(Boolean).join(" | ") || "Nenhum";
    // The print follows the screen: grouped view prints one row per import group, on a fixed column grid.
    const grouped = modoXml === "agrupada";
    const groups = new Map<string, any[]>();
    for (const n of filtered) { const key = grouped ? importGroupKey(n) : `nota:${n.id}`; groups.set(key, [...(groups.get(key) ?? []), n]); }
    const cellText = (ns: any[], c: ColDef): string => {
      if (c.key === "peso" || c.key === "valor") {
        const total = ns.reduce((a, n) => a + Number(c.get(n) ?? 0), 0);
        return c.key === "peso" ? fmtNum(total, 2) : fmtBRL(total);
      }
      if (ns.length === 1) return String(fmt(c.get(ns[0])) ?? "");
      if (c.key === "numero") return ns.map((n) => c.get(n)).join(", ");
      if (c.key === "volumes") return fmtNum(ns.reduce((a, n) => a + Number(c.get(n) ?? 0), 0));
      return [...new Set(ns.map((n) => String(c.get(n) ?? "")).filter(Boolean))].join(" / ");
    };
    const rows = [...groups.values()].map((ns) => cols.map((c) => cellText(ns, c)));
    const PAGE_PX = 1040; // A4 landscape minus 10mm margins, in CSS px
    const numIdx = cols.findIndex((c) => c.key === "numero");
    const base = cols.map((c) => view.widths[c.key] ?? c.width);
    const scale = PAGE_PX / (base.reduce((a, b) => a + b, 0) || 1);
    const px = base.map((w) => w * scale);
    if (numIdx >= 0) {
      const want = groupedNumberWidth(rows.map((r) => r[numIdx] ?? ""), px[numIdx] ?? 0, PAGE_PX * 0.28);
      const rest = PAGE_PX - (px[numIdx] ?? 0);
      const shrink = rest > 0 ? (PAGE_PX - want) / rest : 1;
      px.forEach((w, i) => { px[i] = i === numIdx ? want : w * shrink; });
    }
    const colgroup = `<colgroup>${px.map((w) => `<col style="width:${((w / PAGE_PX) * 100).toFixed(3)}%">`).join("")}</colgroup>`;
    const head = cols.map((c) => `<th${c.align === "right" ? ' class="r"' : ""}>${esc(c.label)}</th>`).join("");
    const body = rows.map((r) => `<tr>${r.map((v, i) => {
      const right = cols[i]?.align === "right" ? ' class="r"' : "";
      if (i !== numIdx) return `<td${right}>${esc(v)}</td>`;
      const fit = fitOneLine(v, (px[i] ?? 0) - 8);
      return `<td style="font-size:${fit.size}px;white-space:${fit.wrap ? "normal" : "nowrap"}">${esc(v)}</td>`;
    }).join("")}</tr>`).join("");
    // Each total sits under its own column, so an unselected column prints no total.
    const totals = cols.map((c) => c.key === "peso" ? fmtNum(totFiltro.peso, 2) : c.key === "volumes" ? totFiltro.volumes.toLocaleString("pt-BR") : c.key === "valor" ? fmtBRL(totFiltro.valor) : "");
    const totalRow = totalsRowHtml(totals, cols.flatMap((c, i) => (c.align === "right" ? [i] : [])));
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Notas Fiscais</title><style>
      @page{size:A4 landscape;margin:10mm}*{color:#000!important;background:#fff!important;box-sizing:border-box}
      body{font-family:Arial,sans-serif;font-size:10px;margin:0}h1{font-size:14px;margin:0 0 4px}p{margin:2px 0}
      table{border-collapse:collapse;width:100%;table-layout:fixed;margin-top:6px}th,td{border:1px solid #000;padding:2px 3px;text-align:left;vertical-align:middle;overflow-wrap:break-word;overflow:hidden}
      th{font-weight:bold}.r{text-align:right}thead{display:table-header-group}tr{page-break-inside:avoid}tr.tot td{border-top:2px solid #000;font-size:11px;white-space:nowrap;overflow:visible}</style></head><body>
      <h1>Transmerida — Notas Fiscais / Depósito</h1>
      <p>Emitido em: ${new Date().toLocaleString("pt-BR")}</p><p>Filtros: ${esc(filtros)}</p>
      <p>NFs: ${filtered.length}${grouped ? ` em ${groups.size} linha(s) agrupada(s)` : ""}</p>
      <table>${colgroup}<thead><tr>${head}</tr></thead><tbody>${body}${totalRow}</tbody></table></body></html>`;
    const w = window.open("", "_blank");
    if (!w) { toast.error("Permita pop-ups para imprimir"); return; }
    w.document.write(html); w.document.close(); w.focus();
    setTimeout(() => w.print(), 300);
  }

  function startResize(e: React.MouseEvent, key: string) {
    e.preventDefault(); e.stopPropagation();
    const startX = e.clientX;
    const startW = view.widths[key] ?? colMap[key].width;
    let w = startW;
    const move = (ev: MouseEvent) => {
      w = Math.max(50, startW + ev.clientX - startX);
      setView((v) => ({ ...v, widths: { ...v.widths, [key]: w } }));
    };
    const up = () => {
      window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up);
      setView((v) => { localStorage.setItem(viewKey, JSON.stringify(v)); return v; });
    };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  }

  function dropCol(target: string) {
    const from = dragCol.current; dragCol.current = null;
    if (!from || from === target) return;
    const order = view.order.filter((k) => k !== from);
    order.splice(order.indexOf(target), 0, from);
    saveView({ ...view, order });
  }

  async function onKey(e: React.KeyboardEvent) {
    if (editing || !active) return;
    const n = notas.find((x: any) => x.id === active.id);
    const col = colMap[active.key];
    if (!n || !col) return;
    if ((e.ctrlKey || e.metaKey) && e.key === "c") {
      await navigator.clipboard.writeText(String(col.get(n)));
      toast.success("Copiado");
    } else if ((e.ctrlKey || e.metaKey) && e.key === "v" && canWrite && col.edit) {
      const txt = (await navigator.clipboard.readText()).trim();
      const raw = col.edit.type === "bool" ? /^(sim|s|true|1)$/i.test(txt)
        : col.edit.type === "date" && /^\d{2}\/\d{2}\/\d{4}$/.test(txt) ? txt.split("/").reverse().join("-") : txt;
      if (selected.has(n.id) && selected.size > 1) {
        for (const sn of notas.filter((x: any) => selected.has(x.id))) await updateCell.mutateAsync({ n: sn, col, raw }).catch(() => {});
        toast.success(`Colado em ${selected.size} nota(s)`);
      } else updateCell.mutate({ n, col, raw });
    } else if ((e.key === "Enter" || e.key === "F2") && canWrite && col.edit) {
      e.preventDefault(); setEditing(active);
    }
  }

  function Cell({ n, col }: { n: any; col: ColDef }) {
    const isEdit = editing?.id === n.id && editing?.key === col.key;
    const isActive = active?.id === n.id && active?.key === col.key;
    const editable = canWrite && !!col.edit;
    const commit = (raw: string | boolean) => { setEditing(null); updateCell.mutate({ n, col, raw }); };
    let content: React.ReactNode;
    if (isEdit && col.edit) {
      const cur = n[col.edit.field];
      content = col.edit.type === "bool" ? (
        <select autoFocus defaultValue={cur ? "1" : "0"} className="h-7 w-full border rounded bg-background"
          onChange={(e) => commit(e.target.value === "1")} onBlur={() => setEditing(null)}>
          <option value="1">Sim</option><option value="0">Não</option>
        </select>
      ) : (
        <input autoFocus type={col.edit.type === "date" ? "date" : "text"}
          defaultValue={cur ?? ""} className="h-7 w-full border border-primary rounded px-1 bg-background"
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") setEditing(null);
          }} />
      );
    } else if (col.key === "numero" && n.numeros_agrupados?.length > 1) {
      content = (
        <Popover>
          <PopoverTrigger className="underline decoration-dotted font-mono">{n.numeros_agrupados.length} notas</PopoverTrigger>
          <PopoverContent className="text-xs"><div className="font-semibold mb-1">Notas agrupadas</div>
            {n.numeros_agrupados.map((num: string) => <div key={num}>{num}</div>)}</PopoverContent>
        </Popover>
      );
    } else if (col.key === "numero") content = <OcorrenciaBadge nota={n} variant="number" />;
    else content = col.render ? col.render(n) : (String(col.get(n)) || "—");
    if (col.key === "numero") content = <>{content}{n.observacoes ? <span title={n.observacoes} aria-label="Tem observação" className="ml-1 inline-block h-2 w-2 rounded-full bg-primary align-middle" /> : null}</>;
    return (
      <td
        key={col.key}
        className={`${col.align === "right" ? "text-right" : ""} ${col.key === "numero" ? "font-mono" : ""} overflow-hidden text-ellipsis ${isActive && !isEdit ? "outline outline-2 -outline-offset-2 outline-primary" : ""} ${editable ? "cursor-cell" : ""}`}
        style={{ maxWidth: view.widths[col.key] ?? col.width }}
        title={editable ? "Duplo clique para editar" : undefined}
        onClick={() => setActive({ id: n.id, key: col.key })}
        onDoubleClick={() => editable && setEditing({ id: n.id, key: col.key })}
      >{content}</td>
    );
  }

  function GroupCell({ ns, col, totals }: { ns: any[]; col: ColDef; totals: { peso: number; volumes: number; valor: number } }) {
    if (col.key === "numero") return <span className="inline-flex max-w-full flex-wrap gap-x-1">{ns.map((n, i) => <span key={n.id}><OcorrenciaBadge nota={n} variant="number" />{i < ns.length - 1 ? "," : ""}</span>)}</span>;
    if (col.key === "peso") return fmtNum(totals.peso, 2);
    if (col.key === "volumes") return fmtNum(totals.volumes);
    if (col.key === "valor") return fmtBRL(totals.valor);
    if (col.key === "carga") { const cs = [...new Map(ns.filter((n) => n.carga_id).map((n) => [n.carga_id, n])).values()]; return cs.length ? <span className="inline-flex flex-wrap gap-1">{cs.map((n) => <CargaLink key={n.carga_id} id={n.carga_id} numero={n.cargas?.numero} />)}</span> : "—"; }
    const values = [...new Set(ns.map((n) => String(col.get(n) ?? "")))];
    if (col.key === "cte") return <span className="font-mono">{values.filter(Boolean).join(", ") || "—"}</span>;
    if (values.length === 1) return col.render ? col.render(ns[0]) : (values[0] || "—");
    return <span title={values.filter(Boolean).join(" • ")} className="italic text-muted-foreground">Diversos ({values.length})</span>;
  }

  function ColHeader({ col }: { col: ColDef }) {
    const activeF = (filters[col.key]?.length ?? 0) > 0;
    const levels = sortLevels(sort);
    const index = levels.findIndex(level => level.key === col.key);
    const level = levels[index];
    const isSorted = !!level;
    const w = view.widths[col.key] ?? col.width;
    return (
      <th key={col.key} className={`relative select-none ${col.align === "right" ? "text-right" : ""}`} style={{ width: w, minWidth: w }}
        draggable onDragStart={() => (dragCol.current = col.key)} onDragOver={(e) => e.preventDefault()} onDrop={() => dropCol(col.key)}>
        <div className={`flex items-center gap-1 ${col.align === "right" ? "justify-end" : ""}`}>
          <span className="truncate cursor-grab">{col.label}</span>
          {level && <span className="inline-flex shrink-0 items-center" title={`Prioridade ${index + 1} de ordenação`}>
            {level.dir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}
            {levels.length > 1 && <sup>{index + 1}</sup>}
          </span>}
          <FilterPopover selected={filters[col.key] ?? []} options={() => optionsFor(col.key)} sorted={isSorted}
            onApply={(vals) => { const f = { ...filters }; if (vals.length) f[col.key] = vals; else delete f[col.key]; setFilters(f); }}
            onSort={(dir) => setSort(addColumnSort(sort, col.key, dir))}
            extra={(close) => <div className="mt-2 border-t pt-2 flex gap-1">
              <Button size="sm" variant="ghost" className="h-7 flex-1" onClick={() => { saveView({ ...view, hidden: [...view.hidden, col.key] }); close(); }}><EyeOff className="h-3 w-3 mr-1" />Ocultar coluna</Button>
              {isSorted && <Button size="sm" variant="ghost" className="h-7" onClick={() => { setSort(null); close(); }}><X className="h-3 w-3 mr-1" />Sem ordem</Button>}
            </div>} />
        </div>
        <span onMouseDown={(e) => startResize(e, col.key)} className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-primary/40" />
      </th>
    );
  }

  const hasFilters = busca || sort || Object.values(filters).some((v) => v.length > 0);
  const displayGroups = new Map<string, any[]>();
  if (modoXml === "agrupada") {
    const all = new Map<string, any[]>();
    for (const n of filtered) { const key = importGroupKey(n); all.set(key, [...(all.get(key) ?? []), n]); }
    [...all.entries()].slice(page * PAGE, page * PAGE + PAGE).forEach(([k, v]) => displayGroups.set(k, v));
  } else for (const n of pageRows) displayGroups.set(`nota:${n.id}`, [n]);
  return (
    <div>
      <DepositoTabs />
      <PageHeader
        title="Notas Fiscais / Depósito"
        subtitle={`${fmtNum(filtered.length)} de ${fmtNum(notas.length)} notas${mostrarTodas ? ` • incluindo Agendamentos${foraDoDeposito ? ` • ${fmtNum(foraDoDeposito)} no Rancheiro` : ""}` : foraDoDeposito ? ` • ${fmtNum(foraDoDeposito)} tratada(s) em Agendamentos ou Rancheiro` : ""}`}
        actions={
          <>
            {cte.element}
            {canWrite && (
              <>
                <input ref={indivRef} type="file" accept=".xml" multiple className="hidden"
                  onChange={(e) => { if (e.target.files) importXml(e.target.files, false); e.target.value = ""; }} />
                <input ref={grupRef} type="file" accept=".xml" multiple className="hidden"
                  onChange={(e) => { if (e.target.files) importXml(e.target.files, true); e.target.value = ""; }} />
                <input ref={xlsRef} type="file" accept=".xlsx,.xls,.csv" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) importExcel(f); e.target.value = ""; }} />
                <MeuDanfeDialog allowGrouping open={openChave} onOpenChange={setOpenChave} onImport={(files, agrupado = false) => importXml(files, agrupado)} />
              </>
            )}
            {(canWrite || cte.allowed) && <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-9" disabled={importando || cte.busy}><Upload className="h-4 w-4 mr-1" /> Importar <ChevronDown className="h-3.5 w-3.5 ml-1" /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                {canWrite && <>
                  <DropdownMenuItem onClick={() => indivRef.current?.click()}>
                    <div><div className="font-medium">XML individual</div><div className="text-[11px] text-muted-foreground">Uma linha por XML</div></div>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => grupRef.current?.click()}>
                    <div><div className="font-medium">XML agrupado</div><div className="text-[11px] text-muted-foreground">Agrupar por destinatário, preservando cada NF</div></div>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setOpenChave(true)}>
                    <div><div className="font-medium">Por chave de acesso</div><div className="text-[11px] text-muted-foreground">Digitar ou ler o código de barras e buscar no MeuDANFE</div></div>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => xlsRef.current?.click()}>
                    <div><div className="font-medium">Planilha Excel</div><div className="text-[11px] text-muted-foreground">Colunas: Nº NF, Fornecedor, Cliente, Cidade, UF, Peso, Volumes, Valor, Recebimento</div></div>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setOpenManual(true)}>
                    <div><div className="font-medium">Manual</div><div className="text-[11px] text-muted-foreground">Digitar os dados da nota</div></div>
                  </DropdownMenuItem>
                </>}
                {cte.allowed && <>
                  {canWrite && <DropdownMenuSeparator />}
                  <DropdownMenuItem onClick={cte.open}>
                    <div><div className="font-medium">CT-e (XML)</div><div className="text-[11px] text-muted-foreground">Preenche o número do CT-e nas notas de cada arquivo</div></div>
                  </DropdownMenuItem>
                </>}
              </DropdownMenuContent>
            </DropdownMenu>}
            <Button type="button" onClick={() => setMostrarTodas((v) => !v)} variant={mostrarTodas ? "default" : "outline"} size="sm" className="h-9" aria-pressed={mostrarTodas} title="Mostrar também as notas de clientes com agendamento">
              <CalendarClock className="h-4 w-4 mr-1" /> {mostrarTodas ? "Mostrando todas" : "Mostrar todas"}{agendamentoCount > 0 ? ` (${fmtNum(agendamentoCount)})` : ""}
            </Button>
            <Button onClick={exportExcel} variant="outline" size="sm" className="h-9"><FileDown className="h-4 w-4 mr-1" /> Exportar Excel</Button>
            <PrintColumnsDialog cols={printCols} />
            <Button onClick={() => printCols.ask(printTable)} variant="outline" size="sm" className="h-9"><Printer className="h-4 w-4 mr-1" /> Imprimir</Button>
          </>
        }
      />

      {importando && <div role="status" className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 text-sm font-semibold">Importando XMLs, aguarde…</div>}
      <Dialog open={!!resultadoXml} onOpenChange={(o) => !o && setResultadoXml(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Resultado da importação</DialogTitle></DialogHeader>
          {resultadoXml && <div className="space-y-2 text-sm">
            <p><b>{resultadoXml.importadas} nota(s) importada(s)</b></p>
            {resultadoXml.erros.length > 0 ? <><p className="text-destructive-ink">{resultadoXml.erros.length} arquivo(s) rejeitado(s)</p><ul className="list-disc pl-5 max-h-60 overflow-auto">{resultadoXml.erros.map((e, i) => <li key={i}>{e}</li>)}</ul></> : <p className="text-muted-foreground">Nenhum arquivo rejeitado.</p>}
          </div>}
          <Button onClick={() => setResultadoXml(null)}>OK</Button>
        </DialogContent>
      </Dialog>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" className="h-9" onClick={() => { setModoXml(modoXml === "agrupada" ? "individual" : "agrupada"); setPage(0); }}>{modoXml === "agrupada" ? "Visualizar Individual" : "Visualizar Agrupado"}</Button>
        <div className="flex items-center gap-2 border rounded-md px-2 h-9 bg-card flex-1 min-w-[220px] max-w-md">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar em todas as colunas..." className="bg-transparent outline-none text-sm flex-1" />
        </div>
        {(canWrite || canFinance) && <DropdownMenu>
          <DropdownMenuTrigger asChild><Button size="sm" className="h-9"><ListChecks className="h-4 w-4 mr-1" />AÇÕES{selected.size > 0 ? ` (${selected.size})` : ""}<ChevronDown className="h-3.5 w-3.5 ml-1" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64">
            <DropdownMenuLabel className="text-[11px]">{selected.size} nota(s) selecionada(s)</DropdownMenuLabel>
            {canFinance && <DropdownMenuItem disabled={selected.size === 0} onClick={() => setFreteOpen(true)}><Calculator className="h-4 w-4 mr-2" />Consultar Frete</DropdownMenuItem>}
            {canWrite && <>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={selected.size === 0} onClick={() => { setPrevData(""); setPrevObs(""); setOpenPrev(true); }}><CalendarClock className="h-4 w-4 mr-2" />Definir previsão de entrega</DropdownMenuItem>
              <DropdownMenuItem disabled={selectedNotes.length !== 1 || !canOfficeDeliverNote(selectedNotes[0])} title={selectedNotes.length === 1 && !canOfficeDeliverNote(selectedNotes[0]) ? "A carga desta nota não está ativa" : undefined} onClick={() => setBaixaNota(selectedNotes[0])}><CheckCircle2 className="h-4 w-4 mr-2" />Dar baixa de entrega</DropdownMenuItem>
              <DropdownMenuItem disabled={selected.size === 0} onClick={() => setRotaOpen(true)}><Truck className="h-4 w-4 mr-2" />Adicionar à rota de entrega</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={!podeMontarCarga} title={podeMontarCarga ? "Criar uma nova carga ou adicionar a uma carga em aberto" : "Selecione apenas notas disponíveis e sem carga"} onClick={() => setOpenCarga(true)}><PackagePlus className="h-4 w-4 mr-2" />Montar carga</DropdownMenuItem>
              <DropdownMenuItem disabled={notasEmCargaAberta.length === 0} title={notasEmCargaAberta.length ? "Devolver as notas selecionadas ao Depósito" : "Selecione notas de uma carga em separação ou carregamento"} onClick={() => setOpenRetirar(true)}><PackageX className="h-4 w-4 mr-2" />Retirar da carga</DropdownMenuItem>
            </>}
          </DropdownMenuContent>
        </DropdownMenu>}
        <select aria-label="Ordenar" className="h-9 rounded-md border bg-card px-2 text-sm" value={`${sortKey}:${sortDir}`}
          onChange={(e) => { const [key, dir] = e.target.value.split(":"); setSort(key && key !== "fluxo" ? { key, dir: dir === "desc" ? "desc" : "asc" } : null); }}>
          <option value="fluxo:asc">Sequência: disponível → planejamento → separação → em rota</option>
          <option value="previsao_entrega:asc">Previsão mais próxima / maior atraso</option>
          <option value="data_chegada:asc">Recebimento mais antigo</option>
          <option value="data_chegada:desc">Recebimento mais recente</option>
          {!["fluxo:asc", "previsao_entrega:asc", "data_chegada:asc", "data_chegada:desc"].includes(`${sortKey}:${sortDir}`) && <option value={`${sortKey}:${sortDir}`}>Ordenação da coluna</option>}
        </select>
        {hasFilters && <Button size="sm" variant="ghost" className="h-9" onClick={() => { setFilters({}); setBusca(""); setSort(null); }}><X className="h-4 w-4 mr-1" />Limpar filtros</Button>}
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button size="sm" variant="outline" className="h-9 ml-auto"><Columns3 className="h-4 w-4 mr-1" />Colunas</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="text-[11px]">Arraste os títulos para reordenar</DropdownMenuLabel>
            {view.order.map((k) => (
              <DropdownMenuCheckboxItem key={k} checked={!view.hidden.includes(k)} onSelect={(e) => e.preventDefault()}
                onCheckedChange={(c) => saveView({ ...view, hidden: c ? view.hidden.filter((h) => h !== k) : [...view.hidden, k] })}>
                {colMap[k].label}
              </DropdownMenuCheckboxItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => saveView(DEFAULT_VIEW)}>Restaurar visualização padrão</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        {(["no_prazo", "proximo", "vencido", "sem_previsao"] as Prazo[]).map((k) => (
          <button key={k} type="button" aria-pressed={prazoFiltro === k} onClick={() => setPrazoFiltro(prazoFiltro === k ? null : k)}
            className={`rounded-full border px-2.5 py-0.5 ${prazoFiltro === k ? "ring-2 ring-primary" : ""}`}>
            <span className={PRAZO_CLASS[k]}>{PRAZO_LABEL[k]}</span> <b>{prazoCount[k]}</b>
          </button>))}
        {prazoFiltro && <button type="button" className="underline text-muted-foreground" onClick={() => setPrazoFiltro(null)}>Mostrar todas</button>}
      </div>
      <Dialog open={openPrev} onOpenChange={setOpenPrev}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Definir previsão de entrega ({selected.size})</DialogTitle></DialogHeader>
          <div className="space-y-3 text-sm">
            <p className="max-h-24 overflow-auto text-muted-foreground">{selectedNotes.map((n: any) => `NF ${n.numero} – ${n.cliente}`).join("; ")}</p>
            {selectedNotes.some((n: any) => n.previsao_entrega) && <p className="rounded border border-warning/50 bg-warning/15 p-2">{selectedNotes.filter((n: any) => n.previsao_entrega).length} nota(s) já têm previsão; a data existente será substituída.</p>}
            <label className="block">Previsão de entrega ao cliente<input type="date" className="mt-1 h-9 w-full rounded-md border bg-background px-2" value={prevData} onChange={(e) => setPrevData(e.target.value)} /></label>
            <label className="block">Observação (opcional)<input className="mt-1 h-9 w-full rounded-md border bg-background px-2" value={prevObs} onChange={(e) => setPrevObs(e.target.value)} /></label>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setOpenPrev(false)}>Cancelar</Button>
              <Button disabled={!prevData || salvarPrevisao.isPending} onClick={() => {
                if (selectedNotes.some((n: any) => n.previsao_entrega) && !confirm("Substituir as previsões existentes?")) return;
                salvarPrevisao.mutate(); }}>Salvar previsão</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      {rotaOpen && <RotaEntregaDialog notas={selectedNotes} onClose={(ok) => { setRotaOpen(false); if (ok) setSelected(new Set()); }} />}
      <ConsultaFreteDialog open={freteOpen} onOpenChange={setFreteOpen} notes={selectedNotes} title="Consulta de Frete — Notas do Depósito" />
      {baixaNota && user && <BaixaDiretaDialog nota={baixaNota} open userId={user.id} onClose={() => { setBaixaNota(null); setSelected(new Set()); }} />}
      {(canWrite || canFinance) && selected.size > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border bg-accent/40 px-3 py-2 text-sm">
          <span className="font-semibold">{selected.size} selecionada(s)</span>
          <span>Peso <b>{fmtKg(totSel.peso)}</b></span>
          <span>Volumes <b>{fmtNum(totSel.volumes)}</b></span>
          <span>Valor <b>{fmtBRL(totSel.valor)}</b></span>
          <span className="truncate max-w-[320px]" title={cidadesSel.join(", ")}>Cidades <b>{cidadesSel.length}</b>: {cidadesSel.slice(0, 4).join(", ")}{cidadesSel.length > 4 ? "…" : ""}</span>
          <div className="ml-auto flex gap-2">
            {canFinance && <Button size="sm" variant="outline" className="h-8" onClick={() => setFreteOpen(true)}><Calculator className="h-3.5 w-3.5 mr-1" /> Consultar frete</Button>}
            {canWrite && <>
              <Button size="sm" className="h-8" disabled={!podeMontarCarga}
                title="Somente notas disponíveis e sem carga; a nota em planejamento sai dele ao entrar na carga" onClick={() => setOpenCarga(true)}>
                <PackagePlus className="h-3.5 w-3.5 mr-1" /> Adicionar à carga
              </Button>
              <PlanejarButton notas={selectedNotes} onDone={() => setSelected(new Set())} />
              <Button size="sm" variant="outline" className="h-8" onClick={() => { setBulkDate(""); setOpenBulkDate(true); }}><CalendarCog className="h-3.5 w-3.5 mr-1" /> Editar data</Button>
              <Button size="sm" variant="destructive" className="h-8" onClick={() => setOpenBulkDelete(true)}><Trash2 className="h-3.5 w-3.5 mr-1" /> Excluir</Button>
            </>}
            <Button size="sm" variant="ghost" className="h-8" onClick={() => setSelected(new Set())}><X className="h-3.5 w-3.5 mr-1" /> Limpar</Button>
          </div>
        </div>
      )}

      <div className="bg-card border rounded-md overflow-hidden">
        <div className="max-h-[calc(100vh-280px)] overflow-auto outline-none" tabIndex={0} onKeyDown={onKey}>
          <table className="table-erp" style={{ tableLayout: "fixed", width: 36 + cols.reduce((total, col) => total + (view.widths[col.key] ?? col.width), 0), minWidth: "100%" }}>
            <colgroup><col style={{ width: 36 }} />{cols.map(col => <col key={col.key} style={{ width: view.widths[col.key] ?? col.width }} />)}</colgroup>
            <thead>
              <tr>
                <th style={{ width: 36 }}>
                  {(canWrite || canFinance) && filtered.length > 0 && (
                    <input type="checkbox"
                      checked={filtered.every((n: any) => selected.has(n.id))}
                      ref={(el) => {
                        if (el) {
                          const some = filtered.some((n: any) => selected.has(n.id));
                          el.indeterminate = some && !filtered.every((n: any) => selected.has(n.id));
                        }
                      }}
                      onChange={(e) => setSelected(e.target.checked ? new Set(filtered.map((n: any) => n.id)) : new Set())} />
                  )}
                </th>
                {cols.map((c) => ColHeader({ col: c }))}
              </tr>
            </thead>
            <tbody>
              {Array.from(displayGroups.entries()).map(([key, ns]) => {
                const grouped = ns.length > 1;
                const expanded = expandedGroups.has(key);
                const totals = sum(ns);
                const individualRows = ns.map((n: any) => (
                  <tr key={n.id} aria-selected={selected.has(n.id)} className={selected.has(n.id) ? "!bg-primary/10" : ""}>
                    <td><input type="checkbox" checked={selected.has(n.id)} disabled={!canWrite && !canFinance} onChange={() => toggle(n.id)} /></td>
                    {cols.map((c) => Cell({ n, col: c }))}
                  </tr>
                ));
                if (!grouped) return individualRows;
                return [<tr key={key} aria-selected={ns.every(n => selected.has(n.id))} className={ns.every(n => selected.has(n.id)) ? "!bg-primary/10" : ""}>
                  <td><input type="checkbox" aria-label={`Selecionar grupo ${displayClient(ns[0])}`} disabled={!canWrite && !canFinance} checked={ns.every(n => selected.has(n.id))} onChange={e => { const next = new Set(selected); ns.forEach(n => e.target.checked ? next.add(n.id) : next.delete(n.id)); setSelected(next); }} /></td>
                  {cols.map((c) => <td key={c.key} className={`${c.align === "right" ? "text-right" : ""} ${c.key === "numero" ? "font-mono !whitespace-normal" : "overflow-hidden text-ellipsis"}`} style={{ maxWidth: view.widths[c.key] ?? c.width }}>{GroupCell({ ns, col: c, totals })}</td>)}
                </tr>];
              })}
              {filtered.length === 0 && (
                <tr><td colSpan={cols.length + 1} className="text-center text-muted-foreground py-8">Nenhuma nota encontrada</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t px-3 py-2 text-[13px] bg-muted">
          <span>Total {hasFilters ? "filtrado" : ""}: <b>{fmtNum(filtered.length)}</b> notas</span>
          <span>Peso <b>{fmtKg(totFiltro.peso)}</b></span>
          <span>Volumes <b>{fmtNum(totFiltro.volumes)}</b></span>
          <span>Valor <b>{fmtBRL(totFiltro.valor)}</b></span>
          <div className="ml-auto flex items-center gap-2">
            <Button size="sm" variant="outline" className="h-7" disabled={page === 0} onClick={() => setPage(page - 1)}>‹</Button>
            <span>Página {page + 1} de {pages}</span>
            <Button size="sm" variant="outline" className="h-7" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>›</Button>
          </div>
        </div>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">Clique numa célula e use Ctrl+C / Ctrl+V. Duplo clique ou Enter para editar. Nº NF, fornecedor e valor vêm do XML e não são editáveis aqui.</p>

      <ManualDialog open={openManual} onOpenChange={setOpenManual} />
      <GerarCargaDialog open={openCarga}
        onOpenChange={(o) => { setOpenCarga(o); if (!o) setSelected(new Set()); }}
        notaIds={Array.from(selected)} />
      <RetirarCargaDialog open={openRetirar} onOpenChange={setOpenRetirar} notas={notasEmCargaAberta} />

      <Dialog open={openBulkDate} onOpenChange={setOpenBulkDate}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Editar data de recebimento ({selected.size})</DialogTitle></DialogHeader>
          <div className="space-y-2"><Label className="text-[11px]">Nova data</Label><Input type="date" value={bulkDate} onChange={(e) => setBulkDate(e.target.value)} /></div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpenBulkDate(false)}>Cancelar</Button>
            <Button disabled={!bulkDate || bulkUpdateDate.isPending} onClick={() => bulkUpdateDate.mutate({ ids: Array.from(selected), data: bulkDate })}>Aplicar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={openBulkDelete} onOpenChange={setOpenBulkDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir {selected.size} nota(s)?</AlertDialogTitle>
            <AlertDialogDescription>Esta ação não pode ser desfeita. As notas selecionadas serão removidas permanentemente.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => bulkDelete.mutate(Array.from(selected))} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}


function ManualDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    numero: "", cliente: "", cidade: "", uf: "", regiao: "", peso: "",
    fornecedor: "", agendamento: false, observacoes: "",
  });
  const mut = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("notas_fiscais").insert({
        ...form,
        peso: Number(form.peso) || 0,
        volumes: 0,
        origem: "manual",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Nota cadastrada");
      qc.invalidateQueries({ queryKey: ["notas"] });
      onOpenChange(false);
      setForm({ numero: "", cliente: "", cidade: "", uf: "", regiao: "", peso: "", fornecedor: "", agendamento: false, observacoes: "" });
    },
    onError: (e: any) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Cadastrar Nota Manual</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Número NF*"><Input value={form.numero} onChange={(e) => setForm({ ...form, numero: e.target.value })} /></Field>
          <Field label="Fornecedor"><Input value={form.fornecedor} onChange={(e) => setForm({ ...form, fornecedor: e.target.value })} /></Field>
          <Field label="Cliente" className="col-span-2"><Input value={form.cliente} onChange={(e) => setForm({ ...form, cliente: e.target.value })} /></Field>
          <Field label="Cidade"><Input value={form.cidade} onChange={(e) => setForm({ ...form, cidade: e.target.value })} /></Field>
          <Field label="UF"><Input value={form.uf} onChange={(e) => setForm({ ...form, uf: e.target.value })} maxLength={2} /></Field>
          <Field label="Região"><Input value={form.regiao} onChange={(e) => setForm({ ...form, regiao: e.target.value })} /></Field>
          <Field label="Peso (kg)"><Input type="number" step="0.001" value={form.peso} onChange={(e) => setForm({ ...form, peso: e.target.value })} /></Field>
          <Field label="Agendamento">
            <div className="flex items-center h-9"><Switch checked={form.agendamento} onCheckedChange={(v) => setForm({ ...form, agendamento: v })} /></div>
          </Field>
          <Field label="Observações" className="col-span-2"><Textarea value={form.observacoes} onChange={(e) => setForm({ ...form, observacoes: e.target.value })} rows={2} /></Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={() => mut.mutate()} disabled={mut.isPending || !form.numero}>Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`space-y-1 ${className}`}>
      <Label className="text-[11px]">{label}</Label>
      {children}
    </div>
  );
}

function RetirarCargaDialog({
  open, onOpenChange, notas,
}: { open: boolean; onOpenChange: (o: boolean) => void; notas: any[] }) {
  const qc = useQueryClient();
  const [motivo, setMotivo] = useState("");
  const cargas = useMemo(() => {
    const byLoad = new Map<string, { numero: string; notas: any[] }>();
    for (const n of notas) {
      const key = String(n.carga_id);
      const entry = byLoad.get(key) ?? { numero: String(n.cargas?.numero ?? ""), notas: [] };
      entry.notas.push(n);
      byLoad.set(key, entry);
    }
    return [...byLoad.entries()];
  }, [notas]);

  const mut = useMutation({
    mutationFn: async () => {
      for (const [cargaId, entry] of cargas) {
        const r = await supabase.rpc("remover_notas_carga_saida", {
          _carga: cargaId, _notas: entry.notas.map((n: any) => n.id), _motivo: motivo.trim(),
        });
        if (r.error) throw r.error;
      }
      return notas.length;
    },
    onSuccess: (n) => {
      toast.success(`${n} nota(s) devolvida(s) ao Depósito`);
      setMotivo("");
      qc.invalidateQueries();
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!mut.isPending) onOpenChange(o); }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Retirar da carga ({notas.length} nota(s))</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <p className="max-h-28 overflow-auto rounded border bg-muted/40 p-2 text-muted-foreground">
            {cargas.map(([id, e]) => `Carga #${e.numero}: ${e.notas.map((n: any) => `NF ${n.numero}`).join(", ")}`).join(" — ")}
          </p>
          <p>As notas voltam ao Depósito como disponíveis. Recebimento, agendamento, observações e histórico são preservados.</p>
          <Field label="Motivo">
            <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} placeholder="Ex.: nota não sairá nesta viagem" />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={mut.isPending}>Voltar</Button>
          <Button variant="destructive" disabled={!motivo.trim() || mut.isPending} onClick={() => mut.mutate()}>
            {mut.isPending ? "Retirando..." : "Retirar e liberar nota(s)"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
