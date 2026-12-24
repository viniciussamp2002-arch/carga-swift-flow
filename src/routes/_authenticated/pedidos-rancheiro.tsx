import { pageHead } from "@/lib/page-head";
import { NotaLink } from "@/components/Consulta";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { DepositoTabs } from "@/components/DepositoTabs";
import { FilterTh } from "@/components/ColumnFilter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { Plus, Upload, Printer, Receipt, AlertTriangle, History, X } from "lucide-react";
import { fmtBRL, fmtDate, fmtDateTime, fmtNum } from "@/lib/format";
import { applyColumnFilters, cascadeOptions, hasActiveFilters, sortRows, type ColFilters, type ColSort } from "@/lib/column-filters";
import { PEDIDO_FIELDS, PEDIDO_STATUS_LABEL, buildPedido, guessMapping, leadTime, splitPasted, type PedidoFieldKey, type PedidoRow } from "@/lib/pedidos-rules";
import { hojeTeresina } from "@/lib/deadline-rules";
import { parseNFeXml, type ParsedNFe } from "@/lib/xml-parser";
import { openReport, tableHtml } from "@/lib/print-report";
import { pickTable } from "@/lib/print-columns";
import { PrintColumnsDialog, usePrintColumns } from "@/components/PrintColumns";

/** Printed columns, in the order of the pedido getters (`get`) of the page. */
const PEDIDO_PRINT_COLUMNS = [{ key: "numero", label: "Pedido" }, { key: "cliente", label: "Cliente" }, { key: "cnpj", label: "CNPJ" }, { key: "rota", label: "Rota" }, { key: "cidade", label: "Cidade" }, { key: "tela", label: "Data na tela" },
  { key: "lead", label: "Lead time" }, { key: "fat", label: "Faturamento" }, { key: "peso", label: "Peso" }, { key: "valor", label: "Valor" }, { key: "m3", label: "M³" }, { key: "status", label: "Status" }, { key: "romaneio", label: "Romaneio" }];
import { RomaneioPrepDialog, RomaneiosArea } from "@/components/Romaneios";
import { FaturamentoArea } from "@/components/RancheiroFaturamento";
import { RomaneioFormDialog } from "@/components/RomaneioEdit";
import { AgendarPedidosDialog, AnexarPedidosDialog, patchPedidos } from "@/components/PedidoReservas";
import { canReservePedido, schedulingClientOf } from "@/lib/pedido-reservas";
import { usePedidoClientNames, useSchedulingClients } from "@/hooks/useClientAliases";
import { Link } from "@tanstack/react-router";
import { CalendarClock, ClipboardPen, PackagePlus } from "lucide-react";

export const Route = createFileRoute("/_authenticated/pedidos-rancheiro")({
  head: () => pageHead("Rancheiro", "Pedidos, romaneios e finalização da operação do Rancheiro"),
  validateSearch: (s: Record<string, unknown>): { area?: Area; rom?: string } => ({
    ...(AREAS.some((a) => a.key === s["area"]) ? { area: s["area"] as Area } : {}),
    ...(typeof s["rom"] === "string" && s["rom"] ? { rom: s["rom"] } : {}),
  }),
  component: RancheiroPage,
});

const FORNECEDOR = "RANCHEIRO";
type Area = "pedidos" | "faturamento" | "romaneios" | "finalizados";
const AREAS: { key: Area; label: string }[] = [{ key: "pedidos", label: "Pedidos" }, { key: "faturamento", label: "Faturamento" }, { key: "romaneios", label: "Romaneios" }, { key: "finalizados", label: "Finalizados" }];

function RancheiroPage() {
  const { area = "pedidos", rom = "" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { canWrite } = useAuth();
  const [novo, setNovo] = useState(false);
  return <div>
    <DepositoTabs />
    <div role="tablist" className="mb-3 flex gap-1">{AREAS.map((a) => <Button key={a.key} role="tab" aria-selected={area === a.key} size="sm" className="h-8" variant={area === a.key ? "default" : "outline"} onClick={() => navigate({ to: ".", search: { area: a.key } })}>{a.label}</Button>)}</div>
    {area === "pedidos" ? <PedidosPage /> : area === "faturamento" ? <>
      <PageHeader title="Rancheiro — Faturamento" subtitle="Todas as notas faturadas do Rancheiro. Selecione as notas para criar um romaneio, mover para outro ou tirar do romaneio." />
      <FaturamentoArea rom={rom} onRom={(v) => navigate({ to: ".", search: v ? { area: "faturamento", rom: v } : { area: "faturamento" } })} />
    </> : <>
      <PageHeader title={area === "romaneios" ? "Rancheiro — Romaneios" : "Rancheiro — Finalizados"} subtitle={area === "romaneios" ? "Romaneios em preparação, faturados, planejados, montados ou em rota. Clique na linha para ver as notas." : "Histórico dos romaneios com a operação concluída"}
        actions={area === "romaneios" && canWrite ? <Button size="sm" className="h-9" onClick={() => setNovo(true)}><Plus className="h-4 w-4 mr-1" />Novo romaneio</Button> : undefined} />
      {novo && <RomaneioFormDialog onClose={() => setNovo(false)} />}
      <RomaneiosArea key={area} finalizados={area === "finalizados"} />
    </>}
  </div>;
}
const d = (v: string | null) => (v ? fmtDate(v + "T12:00") : "");
const STATUS_CLASS: Record<string, string> = { disponivel: "text-info", parcial: "text-warning-tint-foreground", faturado: "text-success-ink", cancelado: "text-destructive-ink" };

function PedidosPage() {
  const { canWrite } = useAuth();
  const hoje = hojeTeresina();
  const [visao, setVisao] = useState("abertos");
  const [busca, setBusca] = useState("");
  const [cf, setCf] = useState<ColFilters>({});
  const [sort, setSort] = useState<ColSort>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [importOpen, setImportOpen] = useState(false);
  const [form, setForm] = useState<any>(null);
  const [faturar, setFaturar] = useState(false);
  const [detalhe, setDetalhe] = useState<any>(null);
  const [reserva, setReserva] = useState<"agenda" | "planejamento" | "carga" | null>(null);
  const qc = useQueryClient();
  const agClients = useSchedulingClients();
  const clientName = usePedidoClientNames();
  const deAgendamento = (p: any) => !!schedulingClientOf(p.cnpj, agClients);
  const destino = (p: any) => [p.agenda_data ? `Agendado ${d(p.agenda_data)}` : "", p.planejamento?.numero ? `Plan. ${p.planejamento.numero}` : "", p.carga?.numero ? `Carga #${p.carga.numero}` : ""].filter(Boolean).join(" · ");
  const soltar = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) => patchPedidos([id], patch),
    onSuccess: () => { toast.success("Pedido retirado"); qc.invalidateQueries(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const { data: pedidos = [] } = useQuery({
    queryKey: ["pedidos-rancheiro"],
    queryFn: async () => {
      const r = await supabase.from("pedidos_fornecedor")
        .select("*, romaneio:romaneio_id(numero,status), planejamento:planejamento_id(numero), carga:carga_id(numero), pedido_notas(nota_id, created_at, registrado_por_nome, notas_fiscais(id, numero, chave_nfe, data_emissao, recebida, status, peso, valor, carga_id))")
        .eq("fornecedor", FORNECEDOR).order("data_tela", { ascending: true, nullsFirst: false });
      if (r.error) throw r.error;
      return r.data ?? [];
    },
  });

  const lt = (p: any) => leadTime(p.data_tela, hoje, p.status === "faturado" ? p.data_faturamento : null);
  const get: Record<string, (p: any) => string> = {
    numero: (p) => p.numero_pedido, cliente: (p) => clientName(p.cliente, p.cnpj), cnpj: (p) => p.cnpj, rota: (p) => p.rota, cidade: (p) => p.cidade,
    tela: (p) => d(p.data_tela), lead: (p) => { const l = lt(p); return l.futura ? "Data futura" : l.dias === null ? "Não definido" : `${l.dias} dia(s)`; },
    fat: (p) => d(p.data_faturamento), peso: (p) => fmtNum(p.peso, 2), valor: (p) => fmtBRL(p.valor), m3: (p) => fmtNum(p.m3, 3),
    status: (p) => PEDIDO_STATUS_LABEL[p.status] ?? p.status,
    romaneio: (p) => p.romaneio?.numero ?? "",
    destino: (p) => destino(p),
  };
  const numeric: Record<string, (p: any) => number> = {
    peso: (p) => Number(p.peso), valor: (p) => Number(p.valor), m3: (p) => Number(p.m3), lead: (p) => lt(p).dias ?? -1,
    tela: (p) => Date.parse(p.data_tela ?? "9999-12-31"), fat: (p) => Date.parse(p.data_faturamento ?? "9999-12-31"),
  };
  const base = useMemo(() => pedidos.filter((p: any) => (visao === "todos" || (visao === "abertos" ? ["disponivel", "parcial"].includes(p.status) : p.status === visao))
    && (!busca.trim() || Object.values(get).some((g) => g(p).toLowerCase().includes(busca.trim().toLowerCase())))), [pedidos, visao, busca, clientName]);
  const rows = useMemo(() => sortRows(applyColumnFilters(base, cf, get), sort, get, numeric), [base, cf, sort, clientName]);
  const selRows = rows.filter((p: any) => sel.has(p.id));
  const tot = (ps: any[]) => ps.reduce((a, p) => ({ n: a.n + 1, peso: a.peso + Number(p.peso), valor: a.valor + Number(p.valor), m3: a.m3 + Number(p.m3) }), { n: 0, peso: 0, valor: 0, m3: 0 });
  const t = tot(rows); const ts = tot(selRows);
  /** Pedidos that can enter a new romaneio: not cancelled and not already in one (billed pedidos from before romaneios are allowed). */
  const aptos = selRows.filter((p: any) => p.status !== "cancelado" && !p.romaneio_id);
  /** Open pedidos can be attached; only those of a registered scheduling client go to Agendamentos. */
  const reservaveis = selRows.filter(canReservePedido);
  const agendaveis = reservaveis.filter(deAgendamento);
  const pendentesFisicos = pedidos.flatMap((p: any) => (p.pedido_notas ?? []).map((v: any) => v.notas_fiscais)).filter((n: any) => n && !n.recebida);
  const pendUnicas = [...new Map(pendentesFisicos.map((n: any) => [n.id, n])).values()];

  const th = (k: string, label: string, cls = "") => <FilterTh label={label} colKey={k} className={cls} options={() => cascadeOptions(base, cf, get, k)} filters={cf} setFilters={setCf} sort={sort} setSort={setSort} />;

  const printCols = usePrintColumns("pedidos-rancheiro", PEDIDO_PRINT_COLUMNS);
  function imprimir() {
    const list = selRows.length ? selRows : rows;
    const filtros = [busca && `Busca: ${busca}`, `Situação: ${visao}`, ...Object.entries(cf).filter(([, v]) => v.length).map(([k, v]) => `${k}: ${v.join(", ")}`), selRows.length ? `${selRows.length} selecionado(s)` : ""].filter(Boolean).join(" | ");
    const tt = tot(list);
    const ok = openReport("Relatório de Pedidos — Rancheiro", [`Filtros: ${filtros || "Nenhum"}`, `Pedidos: ${tt.n}`],
      (() => { const t = pickTable(PEDIDO_PRINT_COLUMNS.map((c) => c.key), printCols.selected, { head: PEDIDO_PRINT_COLUMNS.map((c) => c.label), rows: list.map((p: any) => PEDIDO_PRINT_COLUMNS.map((c) => get[c.key]!(p))), right: [8, 9, 10],
        totals: PEDIDO_PRINT_COLUMNS.map((c) => (c.key === "peso" ? fmtNum(tt.peso, 2) : c.key === "valor" ? fmtBRL(tt.valor) : c.key === "m3" ? fmtNum(tt.m3, 3) : "")) }); return tableHtml(t.head, t.rows, t.right, undefined, undefined, t.totals); })());
    if (!ok) toast.error("Permita pop-ups para imprimir");
  }

  return (
    <div>
      <PageHeader title="Rancheiro — Pedidos" subtitle={`${fmtNum(rows.length)} pedido(s) • selecione os pedidos e gere o romaneio para faturar`}
        actions={<>
          {canWrite && <><Button size="sm" variant="outline" className="h-9" onClick={() => setImportOpen(true)}><Upload className="h-4 w-4 mr-1" />IMPORTAR PEDIDOS</Button>
            <Button size="sm" variant="outline" className="h-9" onClick={() => setForm({})}><Plus className="h-4 w-4 mr-1" />Pedido manual</Button></>}
          <PrintColumnsDialog cols={printCols} />
          <Button size="sm" variant="outline" className="h-9" onClick={() => printCols.ask(imprimir)}><Printer className="h-4 w-4 mr-1" />IMPRIMIR</Button>
          {canWrite && <Button size="sm" className="h-9" disabled={!aptos.length} onClick={() => setFaturar(true)}><Receipt className="h-4 w-4 mr-1" />GERAR ROMANEIO{aptos.length ? ` (${aptos.length})` : ""}</Button>}
        </>} />
      {pendUnicas.length > 0 && <div className="mb-2 rounded-md border border-warning/50 bg-warning/15 p-2 text-sm flex flex-wrap items-center gap-2">
        <AlertTriangle className="h-4 w-4" />{pendUnicas.length} NF faturada(s) aguardando disponibilidade física — só podem ser planejadas ou montadas após a confirmação.
        {canWrite && <LiberarFisico notas={pendUnicas} />}
      </div>}
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {[["abertos", "Aguardando faturamento"], ["faturado", "Faturados"], ["cancelado", "Cancelados"], ["todos", "Todos"]].map(([k, l]) =>
          <Button key={k} size="sm" className="h-8" variant={visao === k ? "default" : "outline"} onClick={() => { setVisao(k!); setSel(new Set()); }}>{l}</Button>)}
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar..." className="h-8 max-w-xs" />
        {(hasActiveFilters(cf) || sort || busca) && <Button size="sm" variant="ghost" className="h-8" onClick={() => { setCf({}); setSort(null); setBusca(""); }}><X className="h-4 w-4 mr-1" />Limpar filtros</Button>}
      </div>
      <div className="mb-2 flex flex-wrap gap-4 text-xs rounded-md border bg-card px-3 py-1.5">
        <span>Pedidos: <b>{t.n}</b></span><span>Peso: <b>{fmtNum(t.peso, 2)}</b></span><span>Valor: <b>{fmtBRL(t.valor)}</b></span><span>M³: <b>{fmtNum(t.m3, 3)}</b></span>
        {selRows.length > 0 && <span className="text-primary">Selecionados: <b>{ts.n}</b> • {fmtNum(ts.peso, 2)} • {fmtBRL(ts.valor)} • {fmtNum(ts.m3, 3)} m³</span>}
      </div>
      {canWrite && selRows.length > 0 && <div className="mb-2 flex flex-wrap items-center gap-2 rounded-md border bg-accent/40 px-3 py-2 text-sm">
        <span className="font-semibold">{selRows.length} pedido(s) selecionado(s)</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" className="h-8" disabled={!agendaveis.length} title={agendaveis.length ? undefined : "Selecione pedidos em aberto de clientes cadastrados como agendamento"} onClick={() => setReserva("agenda")}><CalendarClock className="h-3.5 w-3.5 mr-1" />Enviar para Agendamentos{agendaveis.length ? ` (${agendaveis.length})` : ""}</Button>
          <Button size="sm" variant="outline" className="h-8" disabled={!reservaveis.length} onClick={() => setReserva("planejamento")}><ClipboardPen className="h-3.5 w-3.5 mr-1" />Anexar ao planejamento</Button>
          <Button size="sm" variant="outline" className="h-8" disabled={!reservaveis.length} onClick={() => setReserva("carga")}><PackagePlus className="h-3.5 w-3.5 mr-1" />Anexar à carga</Button>
          <Button size="sm" variant="ghost" className="h-8" onClick={() => setSel(new Set())}><X className="h-3.5 w-3.5 mr-1" />Limpar</Button>
        </div>
      </div>}
      <div className="bg-card border rounded-md max-h-[calc(100vh-300px)] overflow-auto">
        <table className="table-erp">
          <thead><tr>
            <th className="w-8"><Checkbox aria-label="Selecionar todos filtrados" checked={rows.length > 0 && rows.every((p: any) => sel.has(p.id))} onCheckedChange={(c) => setSel(c === true ? new Set(rows.map((p: any) => p.id)) : new Set())} /></th>
            {th("numero", "Nº pedido")}{th("cliente", "Cliente")}{th("cnpj", "CNPJ")}{th("rota", "Rota")}{th("cidade", "Cidade")}{th("tela", "Data na tela")}
            {th("lead", "Lead time")}{th("fat", "Data faturamento")}{th("peso", "Peso", "text-right")}{th("valor", "Valor do pedido", "text-right")}{th("m3", "M³", "text-right")}{th("status", "Status")}{th("romaneio", "Romaneio")}{th("destino", "Agendamento / montagem")}<th />
          </tr></thead>
          <tbody>
            {rows.map((p: any) => { const l = lt(p); return (
              <tr key={p.id} className={sel.has(p.id) ? "bg-accent/40" : ""}>
                <td><Checkbox aria-label={`Selecionar pedido ${p.numero_pedido}`} checked={sel.has(p.id)} onCheckedChange={(c) => { const s = new Set(sel); if (c === true) s.add(p.id); else s.delete(p.id); setSel(s); }} /></td>
                <td className="font-mono font-semibold">{p.numero_pedido}</td><td title={p.cliente}>{clientName(p.cliente, p.cnpj)}{deAgendamento(p) && <span className="pedido-tag ml-1" title="CNPJ de cliente cadastrado como agendamento">Agendamento</span>}</td><td className="font-mono">{p.cnpj || "—"}</td><td>{p.rota || "—"}</td><td>{p.cidade || "—"}</td>
                <td>{d(p.data_tela) || "—"}</td>
                <td className={l.futura ? "text-destructive-ink" : ""}>{l.futura ? <span title="Data na tela posterior a hoje"><AlertTriangle className="inline h-3 w-3 mr-1" />Data futura</span> : l.dias === null ? "Não definido" : `${l.dias} dia(s)`}</td>
                <td>{d(p.data_faturamento) || "—"}</td>
                <td className="text-right">{fmtNum(p.peso, 2)}</td><td className="text-right">{fmtBRL(p.valor)}</td><td className="text-right">{fmtNum(p.m3, 3)}</td>
                <td className={STATUS_CLASS[p.status]}>{PEDIDO_STATUS_LABEL[p.status]}{p.status_fornecedor ? <span className="text-muted-foreground"> • {p.status_fornecedor}</span> : null}</td>
                <td>{p.romaneio ? <span title={p.romaneio.status === "preparacao" ? "Romaneio em preparação" : undefined}>{p.romaneio.numero}{p.romaneio.status === "preparacao" ? " (em preparação)" : ""}</span> : "—"}</td>
                <td className="whitespace-nowrap pedido-row">{destino(p) ? <>
                  {p.agenda_data && <span className="mr-2"><Link to="/agendamentos" className="underline decoration-dotted" title={p.agenda_cliente ?? ""}>Agendado {d(p.agenda_data)}</Link>{canWrite && <button type="button" className="ml-0.5 align-middle" aria-label={`Retirar pedido ${p.numero_pedido} dos agendamentos`} onClick={() => soltar.mutate({ id: p.id, patch: { agenda_data: null } })}><X className="inline h-3 w-3" /></button>}</span>}
                  {p.planejamento?.numero && <span className="mr-2"><Link to="/cargas" search={{ aba: "planejamentos", p: p.planejamento_id }} className="underline decoration-dotted">Plan. {p.planejamento.numero}</Link>{canWrite && <button type="button" className="ml-0.5 align-middle" aria-label={`Retirar pedido ${p.numero_pedido} do planejamento`} onClick={() => soltar.mutate({ id: p.id, patch: { planejamento_id: null } })}><X className="inline h-3 w-3" /></button>}</span>}
                  {p.carga?.numero && <span><Link to="/cargas/$id" params={{ id: p.carga_id }} className="underline decoration-dotted">Carga #{p.carga.numero}</Link>{canWrite && <button type="button" className="ml-0.5 align-middle" aria-label={`Retirar pedido ${p.numero_pedido} da carga`} onClick={() => soltar.mutate({ id: p.id, patch: { carga_id: null } })}><X className="inline h-3 w-3" /></button>}</span>}
                </> : <span className="text-muted-foreground">—</span>}</td>
                <td className="whitespace-nowrap">
                  {canWrite && <Button size="sm" variant="ghost" className="h-7" onClick={() => setForm(p)}>Editar</Button>}
                  <Button size="sm" variant="ghost" className="h-7" aria-label="Detalhes e histórico" onClick={() => setDetalhe(p)}><History className="h-3.5 w-3.5" /></Button>
                </td>
              </tr>); })}
            {!rows.length && <tr><td colSpan={16} className="text-center text-muted-foreground py-8">Nenhum pedido. Use IMPORTAR PEDIDOS ou Pedido manual.</td></tr>}
          </tbody>
        </table>
      </div>
      {reserva === "agenda" && <AgendarPedidosDialog pedidos={reservaveis} onClose={(ok) => { setReserva(null); if (ok) setSel(new Set()); }} />}
      {(reserva === "planejamento" || reserva === "carga") && <AnexarPedidosDialog pedidos={reservaveis} modo={reserva} onClose={(ok) => { setReserva(null); if (ok) setSel(new Set()); }} />}
      {importOpen && <ImportDialog existentes={pedidos} onClose={() => setImportOpen(false)} />}
      {form && <PedidoForm pedido={form} onClose={() => setForm(null)} />}
      {faturar && <RomaneioPrepDialog romaneio={null} pedidos={aptos} onClose={(ok) => { setFaturar(false); if (ok) setSel(new Set()); }} />}
      {detalhe && <DetalhePedido pedido={pedidos.find((p: any) => p.id === detalhe.id) ?? detalhe} onClose={() => setDetalhe(null)} />}
    </div>
  );
}

function LiberarFisico({ notas }: { notas: any[] }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(hojeTeresina());
  const [ids, setIds] = useState<Set<string>>(new Set(notas.map((n) => n.id)));
  const mut = useMutation({
    mutationFn: async () => { const r = await supabase.rpc("liberar_notas_pedido", { _notas: [...ids], _data: data }); if (r.error) throw r.error; return r.data; },
    onSuccess: (c) => { toast.success(`${c} nota(s) com disponibilidade física confirmada`); qc.invalidateQueries(); setOpen(false); },
    onError: (e: any) => toast.error(e.message),
  });
  return <>
    <Button size="sm" variant="outline" className="h-7" onClick={() => setOpen(true)}>Confirmar disponibilidade física</Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-w-md">
      <DialogHeader><DialogTitle>Mercadoria disponível fisicamente</DialogTitle></DialogHeader>
      <div className="space-y-1 max-h-48 overflow-auto text-sm">{notas.map((n) => <label key={n.id} className="flex gap-2 items-center"><Checkbox checked={ids.has(n.id)} onCheckedChange={(c) => { const s = new Set(ids); if (c === true) s.add(n.id); else s.delete(n.id); setIds(s); }} />NF {n.numero}</label>)}</div>
      <Label>Data efetiva de disponibilidade</Label><Input type="date" value={data} max={hojeTeresina()} onChange={(e) => setData(e.target.value)} />
      <DialogFooter><Button disabled={!ids.size || !data || mut.isPending} onClick={() => mut.mutate()}>Confirmar disponibilidade</Button></DialogFooter>
    </DialogContent></Dialog>
  </>;
}

function ImportDialog({ existentes, onClose }: { existentes: any[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [matrix, setMatrix] = useState<unknown[][] | null>(null);
  const [map, setMap] = useState<Partial<Record<PedidoFieldKey, number>>>({});
  const [paste, setPaste] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const load = (m: unknown[][]) => { const clean = m.filter((r) => r.some((c) => String(c ?? "").trim())); setMatrix(clean); setMap(guessMapping((clean[0] ?? []).map(String))); };
  async function readFile(f: File) {
    const wb = XLSX.read(await f.arrayBuffer(), { cellDates: true, raw: false, type: "array" });
    const ws = wb.Sheets[wb.SheetNames[0]!]!;
    load(XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false, defval: "", dateNF: "dd/mm/yyyy" }));
  }
  const headers = (matrix?.[0] ?? []).map(String);
  const parsed = useMemo(() => (matrix ?? []).slice(1).map((r, i) => ({ linha: i + 2, ...buildPedido(r, map) })), [matrix, map]);
  const byNum = new Map(existentes.map((p) => [p.numero_pedido, p]));
  const dupInFile = new Set<string>(); const seen = new Set<string>();
  for (const p of parsed) { if (seen.has(p.row.numero_pedido)) dupInFile.add(p.row.numero_pedido); seen.add(p.row.numero_pedido); }
  const validos = parsed.filter((p) => !p.erros.length && !dupInFile.has(p.row.numero_pedido));
  const novos = validos.filter((p) => !byNum.has(p.row.numero_pedido));
  const atualiza = validos.filter((p) => byNum.has(p.row.numero_pedido));
  const invalidos = parsed.filter((p) => p.erros.length || dupInFile.has(p.row.numero_pedido));

  async function confirmar() {
    setBusy(true);
    try {
      const payload = (r: PedidoRow) => { const o: any = { fornecedor: FORNECEDOR, numero_pedido: r.numero_pedido };
        for (const f of PEDIDO_FIELDS) if (map[f.key] !== undefined && f.key !== "numero_pedido") o[f.key] = (r as any)[f.key]; return o; };
      const all = validos.map((p) => payload(p.row));
      for (let i = 0; i < all.length; i += 500) {
        const r = await supabase.from("pedidos_fornecedor").upsert(all.slice(i, i + 500), { onConflict: "fornecedor,numero_pedido" });
        if (r.error) throw r.error;
      }
      toast.success(`${novos.length} pedido(s) adicionado(s), ${atualiza.length} atualizado(s)${invalidos.length ? `, ${invalidos.length} linha(s) com erro não importada(s)` : ""}`);
      qc.invalidateQueries({ queryKey: ["pedidos-rancheiro"] }); onClose();
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  }

  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-w-5xl max-h-[92vh] overflow-auto">
    <DialogHeader><DialogTitle>Importar pedidos Rancheiro</DialogTitle></DialogHeader>
    {!matrix ? <div className="space-y-3 text-sm">
      <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) readFile(f); e.target.value = ""; }} />
      <Button variant="outline" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4 mr-1" />Escolher planilha Excel ou CSV</Button>
      <div><Label>Ou cole várias linhas copiadas da planilha (com a linha de títulos)</Label>
        <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={8} className="w-full rounded-md border bg-background p-2 font-mono text-xs" placeholder={"Pedido\tCliente\tCNPJ\tRota\tCidade\tData\tPeso\tValor\tM3"} /></div>
      <Button disabled={!paste.trim()} onClick={() => load(splitPasted(paste))}>Ler linhas coladas</Button>
    </div> : <div className="space-y-3 text-sm">
      <div className="font-semibold">Relacione as colunas da planilha com os campos do sistema</div>
      <div className="grid sm:grid-cols-3 gap-2">{PEDIDO_FIELDS.map((f) => <label key={f.key} className="text-xs">{f.label}
        <select className="mt-0.5 h-8 w-full rounded border bg-background px-1" value={map[f.key] ?? ""} onChange={(e) => setMap({ ...map, [f.key]: e.target.value === "" ? undefined : Number(e.target.value) })}>
          <option value="">— não importar —</option>{headers.map((h, i) => <option key={i} value={i}>{h || `Coluna ${i + 1}`}</option>)}</select></label>)}</div>
      <div className="flex flex-wrap gap-3"><b className="text-success-ink">{novos.length} novo(s)</b><b className="text-info">{atualiza.length} a atualizar</b><b className="text-destructive-ink">{invalidos.length} com problema</b></div>
      {invalidos.length > 0 && <ul className="text-destructive-ink text-xs max-h-28 overflow-auto list-disc pl-5">{invalidos.map((p) => <li key={p.linha}>Linha {p.linha}: {[...p.erros, dupInFile.has(p.row.numero_pedido) ? "pedido repetido na planilha" : ""].filter(Boolean).join("; ")}</li>)}</ul>}
      <div className="overflow-auto max-h-72 border rounded"><table className="table-erp"><thead><tr><th>Linha</th><th>Ação</th>{PEDIDO_FIELDS.map((f) => <th key={f.key}>{f.label}</th>)}</tr></thead>
        <tbody>{parsed.slice(0, 200).map((p) => <tr key={p.linha} className={p.erros.length ? "text-destructive-ink" : ""}><td>{p.linha}</td><td>{p.erros.length || dupInFile.has(p.row.numero_pedido) ? "Corrigir" : byNum.has(p.row.numero_pedido) ? "Atualizar" : "Adicionar"}</td>
          {PEDIDO_FIELDS.map((f) => <td key={f.key}>{String((p.row as any)[f.key] ?? "")}</td>)}</tr>)}</tbody></table></div>
      <p className="text-xs text-muted-foreground">Pedidos que não estão na planilha continuam cadastrados. Pedidos já faturados mantêm o faturamento e as notas vinculadas.</p>
      <DialogFooter><Button variant="outline" onClick={() => setMatrix(null)}>Voltar</Button><Button disabled={busy || map.numero_pedido === undefined || !validos.length} onClick={confirmar}>Confirmar importação ({validos.length})</Button></DialogFooter>
    </div>}
  </DialogContent></Dialog>;
}

function PedidoForm({ pedido, onClose }: { pedido: any; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<any>({ numero_pedido: "", cliente: "", cnpj: "", rota: "", cidade: "", data_tela: "", data_faturamento: "", peso: 0, valor: 0, m3: 0, status_fornecedor: "", observacoes: "", status: "disponivel", ...pedido });
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  const mut = useMutation({
    mutationFn: async () => {
      const o = { cliente: f.cliente, cnpj: f.cnpj, rota: f.rota, cidade: f.cidade, data_tela: f.data_tela || null, data_faturamento: f.data_faturamento || null,
        peso: Number(f.peso) || 0, valor: Number(f.valor) || 0, m3: Number(f.m3) || 0, status_fornecedor: f.status_fornecedor, observacoes: f.observacoes ?? "", status: f.status };
      const r = pedido.id ? await supabase.from("pedidos_fornecedor").update(o).eq("id", pedido.id)
        : await supabase.from("pedidos_fornecedor").insert({ ...o, fornecedor: FORNECEDOR, numero_pedido: f.numero_pedido });
      if (r.error) throw r.error.code === "23505" ? new Error("Já existe um pedido com esse número") : r.error;
    },
    onSuccess: () => { toast.success("Pedido salvo"); qc.invalidateQueries({ queryKey: ["pedidos-rancheiro"] }); onClose(); },
    onError: (e: any) => toast.error(e.message),
  });
  const billed = ["faturado", "parcial"].includes(pedido.status);
  const inp = (k: string, label: string, type = "text") => <div><Label className="text-[11px]">{label}</Label><Input type={type} step="any" value={f[k] ?? ""} onChange={(e) => set(k, e.target.value)} disabled={k === "numero_pedido" && !!pedido.id} /></div>;
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-w-2xl">
    <DialogHeader><DialogTitle>{pedido.id ? `Pedido ${pedido.numero_pedido}` : "Novo pedido Rancheiro"}</DialogTitle></DialogHeader>
    <div className="grid sm:grid-cols-3 gap-2">
      {inp("numero_pedido", "Número do pedido")}{inp("cliente", "Cliente")}{inp("cnpj", "CNPJ")}{inp("rota", "Rota")}{inp("cidade", "Cidade")}{inp("data_tela", "Data na tela", "date")}
      {inp("data_faturamento", "Data de faturamento", "date")}{inp("peso", "Peso", "number")}{inp("valor", "Valor do pedido (R$)", "number")}{inp("m3", "M³", "number")}{inp("status_fornecedor", "Status informado pelo fornecedor")}
      <div><Label className="text-[11px]">Situação</Label><select disabled={billed} className="h-10 w-full rounded-md border bg-background px-2" value={f.status} onChange={(e) => set("status", e.target.value)}>
        {billed ? <option value={f.status}>{PEDIDO_STATUS_LABEL[f.status]}</option> : <><option value="disponivel">Disponível</option><option value="cancelado">Cancelado</option></>}</select></div>
    </div>
    {inp("observacoes", "Observações")}
    {f.status === "cancelado" && pedido.status !== "cancelado" && <p className="text-xs text-destructive-ink">Cancele somente quando o fornecedor confirmar.</p>}
    <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button disabled={!f.numero_pedido?.trim() || mut.isPending} onClick={() => mut.mutate()}>Salvar</Button></DialogFooter>
  </DialogContent></Dialog>;
}

function DetalhePedido({ pedido, onClose }: { pedido: any; onClose: () => void }) {
  const clientName = usePedidoClientNames();
  const { data: hist = [] } = useQuery({
    queryKey: ["pedido-historico", pedido.id],
    queryFn: async () => (await supabase.from("historico").select("id,descricao,created_at,acao").eq("entidade_id", pedido.id).order("created_at", { ascending: false }).limit(100)).data ?? [],
  });
  const l = leadTime(pedido.data_tela, hojeTeresina(), pedido.data_faturamento);
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-w-3xl max-h-[90vh] overflow-auto">
    <DialogHeader><DialogTitle>Pedido {pedido.numero_pedido} — {PEDIDO_STATUS_LABEL[pedido.status]}</DialogTitle></DialogHeader>
    <div className="text-sm grid sm:grid-cols-2 gap-1">
      <div>Cliente: <b>{clientName(pedido.cliente, pedido.cnpj)}</b> ({pedido.cnpj || "sem CNPJ"})</div><div>Rota / cidade: {pedido.rota || "—"} / {pedido.cidade || "—"}</div>
      <div>Data na tela: {d(pedido.data_tela) || "—"}</div><div>Faturamento: {d(pedido.data_faturamento) || "—"}{pedido.data_faturamento && l.dias !== null ? ` (lead time ${l.dias} dia(s))` : ""}</div>
      <div>Peso {fmtNum(pedido.peso, 2)} • {fmtBRL(pedido.valor)} • {fmtNum(pedido.m3, 3)} m³</div><div>Status do fornecedor: {pedido.status_fornecedor || "—"}</div>
      {pedido.faturado_em && <div className="sm:col-span-2">Registrado por {pedido.faturado_por_nome} em {fmtDateTime(pedido.faturado_em)}</div>}
    </div>
    <h3 className="font-semibold mt-2">Notas fiscais vinculadas</h3>
    <table className="table-erp"><thead><tr><th>NF</th><th>Chave</th><th>Emissão</th><th>Situação</th><th className="text-right">Peso</th><th className="text-right">Valor</th><th>Vinculado por</th></tr></thead><tbody>
      {(pedido.pedido_notas ?? []).map((v: any) => <tr key={v.nota_id}><td><NotaLink id={v.nota_id} numero={v.notas_fiscais?.numero} /></td><td className="font-mono text-[10px]">{v.notas_fiscais?.chave_nfe}</td><td>{d(v.notas_fiscais?.data_emissao)}</td>
        <td>{v.notas_fiscais?.recebida ? v.notas_fiscais?.status : "Aguardando disponibilidade física"}</td><td className="text-right">{fmtNum(v.notas_fiscais?.peso, 2)}</td><td className="text-right">{fmtBRL(v.notas_fiscais?.valor)}</td><td>{v.registrado_por_nome} • {fmtDateTime(v.created_at)}</td></tr>)}
      {!(pedido.pedido_notas ?? []).length && <tr><td colSpan={7} className="text-muted-foreground">Nenhuma nota vinculada.</td></tr>}
    </tbody></table>
    <h3 className="font-semibold mt-2">Histórico</h3>
    <div className="text-xs divide-y border rounded max-h-60 overflow-auto">{hist.map((h: any) => <div key={h.id} className="p-1.5">{h.descricao}<div className="text-muted-foreground">{fmtDateTime(h.created_at)}</div></div>)}
      {!hist.length && <div className="p-2 text-muted-foreground">Sem alterações registradas.</div>}</div>
  </DialogContent></Dialog>;
}
