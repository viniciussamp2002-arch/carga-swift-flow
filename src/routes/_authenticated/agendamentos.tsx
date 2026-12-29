import { useSupplierNames } from "@/hooks/useSupplierNames";
import { pageHead } from "@/lib/page-head";
import { useClientAliases, useClientColors } from "@/hooks/useClientAliases";
import { NotaLinks } from "@/components/Consulta";
import { groupSchedules, manualScheduleGroupError } from "@/lib/schedule-groups";
import { Checkbox } from "@/components/ui/checkbox";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AgendaBell } from "@/components/AgendaBell";
import { useUndoRedo } from "@/hooks/useUndoRedo";
import { operationDate, operationalSituation, isDelivered } from "@/lib/agenda-reminders";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { DepositoTabs } from "@/components/DepositoTabs";
import { Button } from "@/components/ui/button";
import { MANUAL_STAGES, REC_CLIENTE_LABEL, STAGE_CLASS, STAGE_FLAGS, STAGE_LABEL, scheduleStage, type ManualStage, type ScheduleStage } from "@/lib/agenda";
import { NOTA_STATUS_LABEL, fmtBRL, fmtDate, fmtDateTime, fmtNum } from "@/lib/format";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { Search, Send, FileDown, Undo2, Redo2, History, PackagePlus, Calculator, Printer, X, CheckCircle2 } from "lucide-react";
import { GerarCargaDialog } from "@/components/GerarCargaDialog";
import { PlanejarButton } from "@/components/Planning";
import { ConsultaFreteDialog } from "@/components/FreightConsultation";
import { canAddNotesToOutboundLoad, canOfficeDeliverNote } from "@/lib/load-lifecycle";
import { BaixaDiretaDialog } from "@/components/BaixaDiretaDialog";
import { openReport, tableHtml } from "@/lib/print-report";
import { pickTable } from "@/lib/print-columns";
import { PrintColumnsDialog, usePrintColumns } from "@/components/PrintColumns";

// Printed columns in order; the scheduling date stays merged per day, immediately before weight.
const AG_PRINT: { key: string; label: string; width: number }[] = [{ key: "cliente", label: "Cliente", width: 20 }, { key: "fornecedor", label: "Fornecedor", width: 15 },
  { key: "cidade", label: "Cidade", width: 12 }, { key: "nf", label: "Nota fiscal", width: 8 }, { key: "status", label: "Status", width: 9 }, { key: "data", label: "Data de agendamento", width: 9 }, { key: "peso", label: "Peso", width: 8 }, { key: "volumes", label: "Volumes", width: 6 },
  { key: "obs", label: "Observação", width: 13 }, { key: "horario", label: "Horário", width: 6 }, { key: "recebimento", label: "Recebimento", width: 8 }, { key: "situacao", label: "Situação", width: 11 },
  { key: "carga", label: "Carga", width: 6 }, { key: "planejamento", label: "Planejamento", width: 8 }];
const AG_PRINT_COLUMNS = AG_PRINT.map(({ key, label }) => ({ key, label }));
const AG_PRINT_DEFAULT = ["cliente", "fornecedor", "cidade", "nf", "status", "data", "peso", "volumes", "obs"];
import { Link } from "@tanstack/react-router";
import * as XLSX from "xlsx";
import { FilterTh } from "@/components/ColumnFilter";
import { patchPedidos, usePedidosReservados } from "@/components/PedidoReservas";
import { PEDIDO_FORNECEDOR_LABEL, pedidoAgendaRow, pedidoPrintObs, pedidoSituacao } from "@/lib/pedido-reservas";
import { applyColumnFilters, cascadeOptions, hasActiveFilters, sortRows, type ColFilters, type ColSort } from "@/lib/column-filters";

export const Route = createFileRoute("/_authenticated/agendamentos")({
  head: () => pageHead("Agendamentos", "Agendamento das notas de clientes com agendamento obrigatório"),
  validateSearch: (s: Record<string, unknown>): { nf?: string } => (typeof s.nf === "string" && s.nf ? { nf: s.nf } : {}),
  component: AgendamentosPage,
});

const FILTROS: ("todos" | ScheduleStage)[] = ["todos", "nao_solicitado", "solicitado", "agendado", "entrada", "em_entrega"];
const stageOf = (r: any) => scheduleStage(r, r.nota.status);

function AgendamentosPage() {
  const { canWrite, canFinance, user } = useAuth();
  const [marc, setMarc] = useState<Set<string>>(new Set());
  const [individual, setIndividual] = useState(false);
  const [openCarga, setOpenCarga] = useState(false);
  const [freteOpen, setFreteOpen] = useState(false);
  const [baixaNota, setBaixaNota] = useState<any>(null);
  const qc = useQueryClient();
  const [filtro, setFiltro] = useState<"todos" | ScheduleStage>("todos");
  const [busca, setBusca] = useState("");
  const [colF, setColF] = useState<ColFilters>({});
  const [sort, setSort] = useState<ColSort>(null);
  const [visao, setVisao] = useState<"pendentes" | "historico">("pendentes");
  const { nf } = Route.useSearch();
  useEffect(() => { if (nf) { setBusca(nf); setFiltro("todos"); setVisao("pendentes"); } }, [nf]);
  const hist = useUndoRedo();
  const hoje = operationDate();

  const { data: notaRows = [] } = useQuery({
    queryKey: ["agendamentos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("agendamentos")
        .select("*, nota:nota_id(id, numero, numeros_agrupados, grupo_importacao, fornecedor, cnpj_emissor, cliente, cnpj_destinatario, chave_nfe, carga_entrada_id, carga_id, planejamento_id, romaneio_id, cidade, uf, peso, volumes, valor, data_chegada, status, recebida, entregas(resultado, data_evento), cargas:carga_id(numero, status, situacao), planejamento:planejamento_id(numero), romaneio:romaneio_id(numero))")
        .order("created_at", { ascending: false });
      if (error) throw error;
      // A refused note leaves the scheduling worklist; its refatura is followed in Notas de Devolução.
      return (data ?? []).filter((r: any) => r.nota?.recebida && r.nota.status !== "devolvida");
    },
  });

  // Rancheiro pedidos sent here before billing: same table, pedido colour; once billed the note row replaces them.
  const { data: pedidos = [] } = usePedidosReservados();
  const rows: any[] = useMemo(() => [...notaRows, ...pedidos.filter((p) => p.agenda_data).map(pedidoAgendaRow)], [notaRows, pedidos]);
  const alias = useClientAliases();
  const clienteCor = useClientColors();
  const supplierName = useSupplierNames();
  const clienteNome = (n: any) => alias(n.cliente, n.cnpj_destinatario);
  const filtered = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return rows.filter((r: any) => (visao === "historico" ? isDelivered(r.nota.status) : !isDelivered(r.nota.status)) && (filtro === "todos" || stageOf(r) === filtro) &&
      (!t || [r.nota.numero, clienteNome(r.nota), r.nota.cliente, supplierName(r.nota.fornecedor, r.nota.cnpj_emissor), r.nota.fornecedor, r.nota.cidade, r.protocolo].some((v) => String(v ?? "").toLowerCase().includes(t))));
  }, [rows, filtro, busca, visao, alias, supplierName]);
  const entrega = (r: any) => {
    const e = (r.nota.entregas ?? []).filter((x: any) => x.resultado === "entregue").sort((a: any, b: any) => b.data_evento.localeCompare(a.data_evento))[0];
    return e?.data_evento ?? null;
  };

  const colGet: Record<string, (r: any) => string> = {
    nf: (r) => String(r.nota.numero ?? ""), forn: (r) => r.pedido ? PEDIDO_FORNECEDOR_LABEL : supplierName(r.nota.fornecedor, r.nota.cnpj_emissor), cli: (r) => clienteNome(r.nota) ?? "",
    cid: (r) => `${r.nota.cidade ?? ""}/${r.nota.uf ?? ""}`, data: (r) => r.data_agendada ? fmtDate(r.data_agendada + "T12:00") : "",
    st: (r) => STAGE_LABEL[stageOf(r)], ent: (r) => REC_CLIENTE_LABEL[r.status_recebimento] ?? "",
  };
  colGet.carga = (r) => r.nota.cargas?.numero ? `#${r.nota.cargas.numero}` : "";
  colGet.plan = (r) => r.nota.planejamento?.numero ? `Plan. ${r.nota.planejamento.numero}` : r.nota.romaneio?.numero ? `Romaneio ${r.nota.romaneio.numero}` : "";
  colGet.peso = (r) => fmtNum(r.nota.peso, 2); colGet.sit = (r) => operationalSituation(r, r.nota.status, hoje); colGet.rec = (r) => r.nota.data_chegada ? fmtDate(r.nota.data_chegada + "T12:00") : "";
  colGet.obs = (r) => r.observacoes ?? "";
  colGet.stn = (r) => NOTA_STATUS_LABEL[r.nota.status] ?? ""; colGet.dent = (r) => fmtDateTime(entrega(r)) ?? "";
  const visible = useMemo(() => {
    const base = applyColumnFilters(filtered, colF, colGet);
    return sort ? sortRows(base, sort, colGet, { peso: (r: any) => Number(r.nota.peso ?? 0), data: (r: any) => Date.parse(r.data_agendada ?? "9999-12-31"), rec: (r: any) => Date.parse(r.nota.data_chegada ?? "9999-12-31") })
      : [...base].sort((a: any, b: any) => (a.data_agendada ?? "9999").localeCompare(b.data_agendada ?? "9999"));
  }, [filtered, colF, sort, alias, supplierName]);
  const th = (k: string, label: string, cls = "") => <FilterTh label={label} colKey={k} className={cls} options={() => cascadeOptions(filtered, colF, colGet, k)} filters={colF} setFilters={setColF} sort={sort} setSort={setSort} />;
  const base = rows.filter((r: any) => (visao === "historico") === isDelivered(r.nota.status));
  const contagem = (s: string) => s === "todos" ? base.length : base.filter((r: any) => stageOf(r) === s).length;

  const upd = useMutation({
    mutationFn: async ({ r, campo, valor, label, fromHistory }: { r: any; campo: string; valor: any; label: string; fromHistory?: boolean }) => {
      if (String(r[campo] ?? "") === String(valor ?? "")) return;
      const patch: any = { [campo]: valor === "" ? null : valor };
      const before: Record<string, any> = {};
      if (campo === "status" && valor === "solicitado" && !r.data_solicitacao) {
        patch.data_solicitacao = new Date().toISOString(); patch.solicitante = r.solicitante || user?.email;
      }
      if (campo === "data_agendada" && r.data_agendada && valor && r.data_agendada !== valor && r.status === "confirmado") patch.status = "reagendado";
      for (const k of Object.keys(patch)) before[k] = r[k] ?? null;
      // Só grava se o registro ainda estiver como o usuário viu (não sobrescreve alteração de terceiros).
      let q = supabase.from("agendamentos").update(patch).eq("id", r.id);
      q = r[campo] == null || r[campo] === "" ? q.is(campo, null) : q.eq(campo, r[campo]);
      const { data: done, error } = await q.select("id");
      if (error) throw error;
      if (!done?.length) throw new Error("Este agendamento foi alterado por outra pessoa. Atualize a tela antes de editar ou desfazer.");
      if (!fromHistory) {
        const after = { ...r, ...patch };
        hist.push({
          label: `NF ${r.nota.numero} — ${label}`,
          undo: () => upd.mutateAsync({ r: after, campo, valor: before[campo] ?? "", label: `${label} (desfeito)`, fromHistory: true }).then(() => undefined),
          redo: () => upd.mutateAsync({ r: { ...r, [campo]: before[campo] }, campo, valor: patch[campo] ?? "", label: `${label} (refeito)`, fromHistory: true }).then(() => undefined),
        });
      }
      await supabase.from("historico").insert({ entidade: "agendamento", entidade_id: r.nota.id, acao: "edicao", user_id: user?.id,
        descricao: `NF ${r.nota.numero} — ${label}: "${r[campo] ?? ""}" → "${valor ?? ""}"` });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["agendamentos"] }); qc.invalidateQueries({ queryKey: ["notas"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const saveMany = async (list: any[], patch: Record<string, any>, label: string) => {
    const before = list.map((r) => ({ r, prev: Object.fromEntries(Object.keys(patch).map((k) => [k, r[k] ?? null])) }));
    const apply = async (items: { id: string; nota: any; values: Record<string, any> }[], tag: string) => {
      for (const it of items) {
        const { error } = await supabase.from("agendamentos").update(it.values as any).eq("id", it.id);
        if (error) throw error;
        await supabase.from("historico").insert({ entidade: "agendamento", entidade_id: it.nota.id, acao: "edicao", user_id: user?.id, descricao: `NF ${it.nota.numero} — ${tag}` });
      }
      qc.invalidateQueries({ queryKey: ["agendamentos"] }); qc.invalidateQueries({ queryKey: ["notas"] });
    };
    try {
      const desc = (v: Record<string, any>) => Object.entries(v).filter(([k]) => k !== "protocolo_path").map(([, x]) => x === true ? "marcado" : x === false ? "desmarcado" : `"${x ?? ""}"`).join(", ");
      await apply(list.map((r) => ({ id: r.id, nota: r.nota, values: patch })), `${label}: ${desc(patch)}`);
      hist.push({ label: `${label} — NF ${list.map((r) => r.nota.numero).join(", ")}`,
        undo: () => apply(before.map((b) => ({ id: b.r.id, nota: b.r.nota, values: b.prev })), `${label} (desfeito)`),
        redo: () => apply(list.map((r) => ({ id: r.id, nota: r.nota, values: patch })), `${label} (refeito)`) });
    } catch (e: any) { toast.error(e.message); }
  };
  const solicitar = (r: any) => upd.mutate({ r, campo: "status", valor: "solicitado", label: "Status" });

  // Pedidos are selectable for printing only; note actions (load, plan, delivery, freight, grouping) keep acting on real notes.
  const selNotas = notaRows.filter((r: any) => marc.has(r.nota.id)).map((r: any) => r.nota);
  const selPedidos = rows.filter((r: any) => r.pedido && marc.has(r.nota.id));
  const selectedSchedules = notaRows.filter((r: any) => marc.has(r.nota.id));
  const groupError = manualScheduleGroupError(selectedSchedules);
  const groupMutation = useMutation({
    mutationFn: async (split: boolean) => {
      if (!canWrite || !selectedSchedules.length) throw new Error("Selecione as notas para alterar o agrupamento");
      if (!split && groupError) throw new Error(groupError);
      const { data, error } = await supabase.from("agendamentos").update({ grupo_exibicao: split ? "individual" : crypto.randomUUID() }).in("id", selectedSchedules.map((r) => r.id)).select("id");
      if (error) throw error;
      if (data?.length !== selectedSchedules.length) throw new Error("Nem todas as notas puderam ser alteradas. Atualize Agendamentos e tente novamente.");
    },
    onSuccess: async (_, split) => { await qc.invalidateQueries({ queryKey: ["agendamentos"] }); setMarc(new Set()); setIndividual(false); toast.success(split ? "Notas separadas em Agendamentos" : "Notas agrupadas em Agendamentos"); },
    onError: (e: any) => toast.error(e.message),
  });
  const totSel = [...selNotas, ...selPedidos.map((r: any) => r.nota)].reduce((a: { peso: number; volumes: number }, n: any) => ({ peso: a.peso + Number(n.peso ?? 0), volumes: a.volumes + Number(n.volumes ?? 0) }), { peso: 0, volumes: 0 });
  const pickNotas = (ids: string[], on: boolean) => { const s = new Set(marc); ids.forEach((i) => (on ? s.add(i) : s.delete(i))); setMarc(s); };
  const printCols = usePrintColumns("agendamentos", AG_PRINT_COLUMNS, AG_PRINT_DEFAULT);
  function imprimir() {
    const list = marc.size ? visible.filter((r: any) => marc.has(r.nota.id)) : visible;
    // Printing uses the same imported or explicitly chosen schedule groups as the screen.
    const lines: any[][] = groupSchedules(list).flatMap((g: any) => g.header ? [] : individual ? g.rows.map((r: any) => [r]) : [g.rows]);
    const sum = (rs: any[], k: "peso" | "volumes") => rs.reduce((a: number, r: any) => a + Number(r.nota[k] ?? 0), 0);
    const uniq = (vs: string[]) => [...new Set(vs.filter(Boolean))].join(" / ");
    const rowsOut = lines.map((rs) => {
      const by: Record<string, string> = { data: colGet.data!(rs[0]) || "Sem data", cliente: clienteNome(rs[0].nota), fornecedor: colGet.forn!(rs[0]), cidade: uniq(rs.map((r) => colGet.cid!(r))),
        nf: rs.map((r) => r.nota.numero).join(", "), status: uniq(rs.map((r) => colGet.st!(r))), peso: fmtNum(sum(rs, "peso"), 2), volumes: fmtNum(sum(rs, "volumes")), obs: rs[0].pedido ? pedidoPrintObs(rs.map((r) => r.observacoes ?? "")) : uniq(rs.map((r) => r.observacoes ?? "")),
        horario: uniq(rs.map((r) => r.horario ?? "")), recebimento: uniq(rs.map((r) => colGet.rec!(r))), situacao: uniq(rs.map((r) => colGet.sit!(r))), carga: uniq(rs.map((r) => colGet.carga!(r))), planejamento: uniq(rs.map((r) => colGet.plan!(r))) };
      return AG_PRINT.map((c) => by[c.key] ?? "");
    });
    const at = (k: string) => AG_PRINT.findIndex((c) => c.key === k);
    // Only the columns chosen before printing are printed.
    const t = pickTable(AG_PRINT.map((c) => c.key), printCols.selected, { head: AG_PRINT.map((c) => c.label), rows: rowsOut, right: [at("peso"), at("volumes")], widths: AG_PRINT.map((c) => c.width), fit: at("nf"), merge: at("data"),
      totals: AG_PRINT.map((c) => (c.key === "peso" ? fmtNum(sum(list, "peso"), 2) : c.key === "volumes" ? fmtNum(sum(list, "volumes")) : "")) });
    const ok = openReport("Relação de Agendamentos", [`${[[list.filter((r: any) => !r.pedido).length, "nota(s)"], [list.filter((r: any) => r.pedido).length, "pedido(s) ainda sem nota"]].filter(([n]) => n).map((x) => x.join(" ")).join(" e ") || "0 nota(s)"}${marc.size ? " selecionada(s)" : ""}${individual ? "" : ` em ${lines.length} linha(s) agrupada(s)`}`],
      // One date per day (merged cell) and a thick line between days, even when the date column is not printed.
      tableHtml(t.head, t.rows, t.right, undefined, undefined, t.totals, { groups: lines.map((rs) => rs[0].data_agendada ?? ""), merge: t.merge, compact: true }));
    if (!ok) toast.error("Permita pop-ups para imprimir");
  }

  function exportar() {
    const ws = XLSX.utils.json_to_sheet(filtered.map((r: any) => ({
      "Nº NF": r.nota.numero, Fornecedor: colGet.forn!(r), Cliente: clienteNome(r.nota),
      CNPJ: r.nota.cnpj_destinatario, "Cidade/UF": `${r.nota.cidade}/${r.nota.uf ?? ""}`, Peso: r.nota.peso, Volumes: r.nota.volumes,
      Valor: r.nota.valor, Recebimento: r.nota.data_chegada ,
      "Data agendada": r.data_agendada, Horário: r.horario, Status: STAGE_LABEL[stageOf(r)], Carga: colGet.carga!(r), Planejamento: colGet.plan!(r),
      "Entrada cliente": REC_CLIENTE_LABEL[r.status_recebimento],
      "Status entrega": NOTA_STATUS_LABEL[r.nota.status], "Data entrega": entrega(r), Observações: r.observacoes,
    })));
    const pesoColumn = Object.entries(ws).find(([, cell]) => cell.v === "Peso")?.[0];
    if (pesoColumn) {
      const column = XLSX.utils.decode_cell(pesoColumn).c;
      filtered.forEach((_, row) => {
        const cell = ws[XLSX.utils.encode_cell({ c: column, r: row + 1 })];
        if (cell?.t === "n") cell.z = "#,##0.00";
      });
    }
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Agendamentos");
    XLSX.writeFile(wb, `agendamentos-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  const txt = (r: any, campo: string, label: string, type = "text", w = "w-32") => canWrite
    ? <input type={type} defaultValue={r[campo] ?? ""} key={r[campo] ?? ""} className={`h-8 ${w} border rounded px-1 bg-background`}
        onBlur={(e) => upd.mutate({ r, campo, valor: e.target.value, label })} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
    : (r[campo] ?? "—");
  const sel = (r: any, campo: string, label: string, opts: Record<string, string>) => canWrite
    ? <select value={r[campo]} className="h-8 border rounded px-1 bg-background" onChange={(e) => upd.mutate({ r, campo, valor: e.target.value, label })}>
        {Object.entries(opts).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
    : opts[r[campo]];

  return (
    <div>
      <DepositoTabs />
      <PageHeader title="Agendamentos" subtitle="Notas de clientes com agendamento obrigatório — continuam no depósito até a saída"
        actions={<div className="flex gap-2 items-center">
          <Button size="icon" variant="outline" className="h-9 w-9" disabled={!hist.canUndo} title={hist.nextUndo ? `Desfazer: ${hist.nextUndo} (Ctrl+Z)` : "Nada para desfazer"} aria-label="Desfazer" onClick={() => hist.undo().catch((e) => toast.error(e.message))}><Undo2 className="h-4 w-4" /></Button>
          <Button size="icon" variant="outline" className="h-9 w-9" disabled={!hist.canRedo} title={hist.nextRedo ? `Refazer: ${hist.nextRedo} (Ctrl+Y)` : "Nada para refazer"} aria-label="Refazer" onClick={() => hist.redo().catch((e) => toast.error(e.message))}><Redo2 className="h-4 w-4" /></Button>
          <AgendaBell counts={(["nao_solicitado", "solicitado", "agendado"] as const).map((stage) => ({ stage, n: rows.filter((r: any) => stageOf(r) === stage).length }))} onPick={(stage) => { setVisao("pendentes"); setFiltro(stage); }} />
          <PrintColumnsDialog cols={printCols} />
          <Button size="sm" variant="outline" className="h-9" onClick={() => printCols.ask(imprimir)}><Printer className="h-4 w-4 mr-1" />Imprimir relação</Button>
          <Button size="sm" variant="outline" className="h-9" onClick={exportar}><FileDown className="h-4 w-4 mr-1" />Exportar Excel</Button></div>} />
      <div className="mb-2 flex gap-1">
        <Button size="sm" variant={visao === "pendentes" ? "default" : "outline"} className="h-8" onClick={() => setVisao("pendentes")}>Pendências operacionais</Button>
        <Button size="sm" variant={visao === "historico" ? "default" : "outline"} className="h-8" onClick={() => setVisao("historico")}>Histórico (entregues)</Button>
        <Button size="sm" variant="outline" className="h-8 ml-2" onClick={() => setIndividual(!individual)}>{individual ? "Visualizar Agrupado" : "Visualizar Individual"}</Button>
      </div>
      <p className="mb-2 text-xs text-muted-foreground">Grupos da importação são preservados. Notas individuais só se juntam quando você seleciona e agrupa aqui.</p>
      <div className="mb-2 flex flex-wrap gap-2 items-center">
        <select aria-label="Status do agendamento" value={filtro} onChange={(e) => setFiltro(e.target.value as "todos" | ScheduleStage)} className="h-8 border rounded-md px-2 bg-card text-sm">
          {FILTROS.map((f) => <option key={f} value={f}>{f === "todos" ? "Todos os status" : STAGE_LABEL[f]} ({contagem(f)})</option>)}</select>
        {(hasActiveFilters(colF) || sort) && <Button size="sm" variant="ghost" className="h-8" onClick={() => { setColF({}); setSort(null); }}>Limpar filtros</Button>}
        <div className="flex items-center gap-2 border rounded-md px-2 h-8 bg-card ml-auto min-w-[220px]">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar..." className="bg-transparent outline-none text-sm flex-1" />
        </div>
      </div>
      {marc.size > 0 && <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border bg-accent/40 px-3 py-2 text-sm">
        <span className="font-semibold">{[selNotas.length ? `${selNotas.length} nota(s)` : "", selPedidos.length ? `${selPedidos.length} pedido(s)` : ""].filter(Boolean).join(" e ")} selecionada(s)</span>{selPedidos.length > 0 && <span className="text-xs text-muted-foreground">Pedidos entram só na impressão</span>}<span>Peso <b>{fmtNum(totSel.peso, 2)} kg</b></span><span>Volumes <b>{fmtNum(totSel.volumes)}</b></span>
        <div className="ml-auto flex flex-wrap gap-2">
          {canWrite && selNotas.length > 0 && <><Button size="sm" variant="outline" className="h-8" disabled={!!groupError || groupMutation.isPending} title={groupError ?? "Agrupa somente nesta tela, sem alterar a importação ou o frete"} onClick={() => groupMutation.mutate(false)}>Agrupar selecionadas</Button>
            <Button size="sm" variant="outline" className="h-8" disabled={groupMutation.isPending} title="Separa somente em Agendamentos, sem alterar os grupos importados" onClick={() => groupMutation.mutate(true)}>Separar selecionadas</Button></>}
          {canFinance && selNotas.length > 0 && <Button size="sm" variant="outline" className="h-8" onClick={() => setFreteOpen(true)}><Calculator className="h-3.5 w-3.5 mr-1" />Consultar frete</Button>}
          {canWrite && selNotas.length > 0 && <><Button size="sm" className="h-8" disabled={!canAddNotesToOutboundLoad(selNotas)} title="Somente notas disponíveis e sem carga; a nota em planejamento sai dele ao entrar na carga" onClick={() => setOpenCarga(true)}><PackagePlus className="h-3.5 w-3.5 mr-1" />Adicionar à carga</Button>
            <PlanejarButton notas={selNotas} onDone={() => setMarc(new Set())} />
            <Button size="sm" variant="outline" className="h-8" disabled={selNotas.length !== 1 || !canOfficeDeliverNote(selNotas[0])}
              title={selNotas.length !== 1 ? "Selecione uma nota por vez para dar baixa" : !canOfficeDeliverNote(selNotas[0]) ? (selNotas[0].status === "entregue" ? "Nota já entregue" : "A carga desta nota não está ativa") : undefined}
              onClick={() => setBaixaNota(selNotas[0])}><CheckCircle2 className="h-3.5 w-3.5 mr-1" />Dar baixa de entrega</Button></>}
          <Button size="sm" variant="outline" className="h-8" onClick={() => printCols.ask(imprimir)}><Printer className="h-3.5 w-3.5 mr-1" />Imprimir selecionadas</Button>
          <Button size="sm" variant="ghost" className="h-8" onClick={() => setMarc(new Set())}><X className="h-3.5 w-3.5 mr-1" />Limpar</Button>
        </div>
      </div>}
      {baixaNota && user && <BaixaDiretaDialog nota={baixaNota} open userId={user.id} onClose={() => { setBaixaNota(null); setMarc(new Set()); }} />}
      <ConsultaFreteDialog open={freteOpen} onOpenChange={setFreteOpen} notes={selNotas} title="Consulta de Frete — Agendamentos" />
      <GerarCargaDialog open={openCarga} onOpenChange={(o) => { setOpenCarga(o); if (!o) setMarc(new Set()); }} notaIds={selNotas.map((n: any) => n.id)} />
      <div className="bg-card border rounded-md max-h-[calc(100vh-280px)] overflow-auto">
        <table className="table-erp [&_th]:px-1.5 [&_td]:px-1.5 [&_td]:py-0.5">
          <thead><tr>
            <th className="w-8"><Checkbox aria-label="Selecionar todas as notas e pedidos filtrados" checked={visible.length > 0 && visible.every((r: any) => marc.has(r.nota.id))} onCheckedChange={(c) => setMarc(c === true ? new Set(visible.map((r: any) => r.nota.id)) : new Set())} /></th>
            {th("cli", "Cliente")}{th("forn", "Fornecedor")}{th("cid", "Cidade")}{th("nf", "Nota Fiscal")}{th("peso", "Peso (kg)", "text-right")}{th("carga", "Carga")}{th("plan", "Planejamento")}{th("data", "Data de Agendamento")}
            {th("st", "Status")}{th("obs", "Observação")}
          </tr></thead>
          <tbody>
            {groupSchedules(visible).map((g) => g.header
              ? <tr key={g.key} className="bg-muted/60"><td colSpan={11} className="font-bold border-t-2 border-foreground/40 pt-2">{g.date ? fmtDate(g.date + "T12:00") : "Sem data definida"} <span className="font-normal text-muted-foreground">· {g.count} nota(s)</span></td></tr>
              : (individual ? g.rows.map((r: any) => [r]) : [g.rows]).map((rs: any[]) => rs[0].pedido ? <PedidoRow key={individual ? rs[0].id : g.key} rows={rs} canWrite={canWrite} cor={clienteCor(rs[0].pedido.cnpj)} checked={rs.every((r) => marc.has(r.nota.id))} onCheck={(on) => pickNotas(rs.map((r) => r.nota.id), on)} /> : <GroupRow key={individual ? rs[0].id : g.key} rows={rs} canWrite={canWrite} nome={clienteNome(rs[0].nota)} cor={clienteCor(rs[0].nota.cnpj_destinatario)} saveMany={saveMany}
                  checked={rs.every((r) => marc.has(r.nota.id))} onCheck={(on) => pickNotas(rs.map((r) => r.nota.id), on)} />))}
            {visible.length === 0 && <tr><td colSpan={11} className="text-center text-muted-foreground py-8">
              Nenhum agendamento. Notas de clientes marcados com agendamento em Cadastros › Clientes aparecem aqui ao serem recebidas.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function GroupRow({ rows, canWrite, nome, cor, saveMany, checked, onCheck }: { rows: any[]; canWrite: boolean; nome: string; cor: string | null; saveMany: (rows: any[], patch: Record<string, any>, label: string) => Promise<void>; checked: boolean; onCheck: (on: boolean) => void }) {
  const supplierName = useSupplierNames();
  const n = rows[0].nota;
  const notas = rows.map((r) => ({ id: r.nota.id, numero: r.nota.numeros_agrupados?.length ? r.nota.numeros_agrupados.join(" + ") : r.nota.numero }));
  const obs = [...new Set(rows.map((r) => r.observacoes ?? ""))];
  const stages = [...new Set(rows.map((r) => scheduleStage(r, r.nota.status)))];
  const stage = stages.length === 1 ? stages[0]! : null;
  // Delivery steps come from the note itself (load on the road / delivery confirmed), so they are not chosen here.
  const fixed = stages.every((x) => x === "em_entrega" || x === "entregue");
  const date = [...new Set(rows.map((r) => r.data_agendada ?? ""))];
  const planos = [...new Map(rows.filter((r) => r.nota.planejamento).map((r) => [r.nota.planejamento_id, r.nota.planejamento.numero])).entries()];
  const cargas = [...new Map(rows.filter((r) => r.nota.cargas?.numero).map((r) => [r.nota.carga_id as string, r.nota.cargas.numero])).entries()];
  const romaneios = [...new Set(rows.filter((r) => r.nota.romaneio?.numero).map((r) => r.nota.romaneio.numero))];
  return <tr className={`${cor ? `client-row-${cor}` : ""} ${checked ? "!bg-primary/10" : ""}`}>
    <td><Checkbox aria-label={`Selecionar NF ${notas.map((x) => x.numero).join(", ")}`} checked={checked} onCheckedChange={(v) => onCheck(v === true)} /></td>
    <td title={n.cliente} className="font-semibold">{nome}</td>
    <td>{supplierName(n.fornecedor, n.cnpj_emissor)}</td>
    <td>{n.cidade}{n.uf && `/${n.uf}`}</td>
    <td className="font-mono"><NotaLinks notas={notas} /></td>
    <td className="text-right font-mono whitespace-nowrap">{fmtNum(rows.reduce((s, r) => s + Number(r.nota.peso ?? 0), 0), 2)}</td>
    <td className="font-mono whitespace-nowrap">{cargas.length ? cargas.map(([id, num]) => <Link key={id} to="/cargas/$id" params={{ id }} className="mr-1 font-semibold text-primary hover:underline" title="Abrir a carga">#{num}</Link>) : <span className="text-muted-foreground">—</span>}</td>
    <td className="whitespace-nowrap">{planos.length || romaneios.length ? <>
      {planos.map(([id, num]) => <Link key={id} to="/cargas" search={{ aba: "planejamentos", p: id }} className="mr-1 underline decoration-dotted underline-offset-2 hover:text-primary" title="Abrir o planejamento">Plan. {num}</Link>)}
      {romaneios.map((r) => <span key={r} className="mr-1">Romaneio {r}</span>)}</> : <span className="text-muted-foreground">—</span>}</td>
    <td>{canWrite ? <input type="date" aria-label={`Data de agendamento NF ${notas.map((x) => x.numero).join(", ")}`} defaultValue={date.length === 1 ? date[0] : ""} key={date.join("|")} className="h-7 w-32 border rounded px-1 bg-background"
      onBlur={(e) => { if (date.length === 1 && e.target.value === date[0]) return; saveMany(rows, { data_agendada: e.target.value || null }, "Data agendada"); }} /> : (date[0] ? fmtDate(date[0] + "T12:00") : "—")}</td>
    <td className="whitespace-nowrap">{fixed || !canWrite
      ? <span className={`inline-block rounded border px-2 py-0.5 text-xs font-semibold ${stage ? STAGE_CLASS[stage] : "bg-muted"}`} title={fixed ? "Definido pela carga em rota ou pela baixa da entrega" : undefined}>{stage ? STAGE_LABEL[stage] : stages.map((x) => STAGE_LABEL[x]).join(" / ")}</span>
      : <select aria-label={`Status NF ${notas.map((x) => x.numero).join(", ")}`} value={stage && stage !== "em_entrega" && stage !== "entregue" ? stage : ""} title={stage ? undefined : `Status diferentes: ${stages.map((x) => STAGE_LABEL[x]).join(", ")}. Escolha um para aplicar a todas as notas da linha.`}
          className={`h-7 cursor-pointer rounded border px-1 text-xs font-semibold ${stage ? STAGE_CLASS[stage] : "bg-background"}`}
          onChange={(e) => { const v = e.target.value as ManualStage; if (v) saveMany(rows, STAGE_FLAGS[v], `Status: ${STAGE_LABEL[v]}`); }}>
          {!stage && <option value="">Diversos</option>}
          {MANUAL_STAGES.map((k) => <option key={k} value={k} className="bg-background text-foreground">{STAGE_LABEL[k]}</option>)}</select>}</td>
    <td>{canWrite ? <input aria-label={`Observação NF ${notas.map((x) => x.numero).join(", ")}`} defaultValue={obs.length === 1 ? obs[0] : ""} placeholder={obs.length > 1 ? "Observações diferentes" : "Responsável, orientações…"} key={obs.join("|")} className="h-7 w-48 border rounded px-1 bg-background"
      onBlur={(e) => { if (obs.length === 1 && e.target.value === obs[0]) return; if (obs.length > 1 && !e.target.value) return; saveMany(rows, { observacoes: e.target.value }, "Observação"); }} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} /> : (obs.join(" / ") || "—")}</td>
  </tr>;
}

/** Rancheiro pedido(s) scheduled before billing: pedido colour, status fixed as Agendado, no note actions. */
function PedidoRow({ rows, canWrite, cor, checked, onCheck }: { rows: any[]; canWrite: boolean; cor: string | null; checked: boolean; onCheck: (on: boolean) => void }) {
  const qc = useQueryClient();
  const peds = rows.map((r) => r.pedido);
  const ids = peds.map((p) => p.id);
  const nums = peds.map((p) => p.numero_pedido).join(", ");
  const date = [...new Set(rows.map((r) => r.data_agendada ?? ""))];
  const obs = [...new Set(rows.map((r) => r.observacoes ?? ""))];
  const save = async (patch: Record<string, unknown>, msg: string) => { try { await patchPedidos(ids, patch); toast.success(msg); qc.invalidateQueries(); } catch (e: any) { toast.error(e.message); } };
  const n = rows[0].nota;
  const planos = [...new Map(peds.filter((p) => p.planejamento?.numero).map((p) => [p.planejamento_id as string, p.planejamento.numero])).entries()];
  const cargas = [...new Map(peds.filter((p) => p.carga?.numero).map((p) => [p.carga_id as string, p.carga.numero])).entries()];
  return <tr className={`pedido-row ${cor ? `client-row-${cor}` : ""}`} title={peds.map((p) => `Pedido ${p.numero_pedido}: ${pedidoSituacao(p)}`).join("\n")}>
    <td><Checkbox aria-label={`Selecionar pedido ${nums}`} checked={checked} onCheckedChange={(v) => onCheck(v === true)} /></td>
    <td className="font-semibold">{n.cliente}</td>
    <td>{PEDIDO_FORNECEDOR_LABEL}</td>
    <td>{[...new Set(rows.map((r) => r.nota.cidade).filter(Boolean))].join(" / ") || "—"}</td>
    <td className="font-mono whitespace-nowrap"><span className="pedido-tag mr-1">Pedido</span>{nums}</td>
    <td className="text-right font-mono whitespace-nowrap">{fmtNum(rows.reduce((s, r) => s + Number(r.nota.peso ?? 0), 0), 2)}</td>
    <td className="font-mono whitespace-nowrap">{cargas.length ? cargas.map(([id, num]) => <Link key={id} to="/cargas/$id" params={{ id }} className="mr-1 font-semibold hover:underline">#{num}</Link>) : "—"}</td>
    <td className="whitespace-nowrap">{planos.length ? planos.map(([id, num]) => <Link key={id} to="/cargas" search={{ aba: "planejamentos", p: id }} className="mr-1 underline decoration-dotted underline-offset-2">Plan. {num}</Link>) : "—"}</td>
    <td>{canWrite ? <input type="date" aria-label={`Data de agendamento pedido ${nums}`} defaultValue={date.length === 1 ? date[0] : ""} key={date.join("|")} className="h-7 w-32 border rounded px-1 bg-background"
      onBlur={(e) => { if (!e.target.value || (date.length === 1 && e.target.value === date[0])) return; save({ agenda_data: e.target.value }, "Data do pedido alterada"); }} /> : (date[0] ? fmtDate(date[0] + "T12:00") : "—")}</td>
    <td className="whitespace-nowrap"><span className="inline-block rounded border px-2 py-0.5 text-xs font-semibold stage-agendado" title="Pedido ainda não faturado; ao faturar passa a ser a linha da nota">Agendado</span>
      {canWrite && <Button size="sm" variant="ghost" className="ml-1 h-7 px-1 text-xs" aria-label={`Retirar pedido ${nums} dos agendamentos`} title="Retirar dos agendamentos (o pedido continua no Rancheiro)" onClick={() => { if (window.confirm(`Retirar o(s) pedido(s) ${nums} dos agendamentos?`)) save({ agenda_data: null }, "Pedido retirado dos agendamentos"); }}><X className="h-3.5 w-3.5" /></Button>}</td>
    <td>{canWrite ? <input aria-label={`Observação pedido ${nums}`} defaultValue={obs.length === 1 ? obs[0] : ""} key={obs.join("|")} placeholder="Responsável, orientações…" className="h-7 w-48 border rounded px-1 bg-background"
      onBlur={(e) => { if (obs.length === 1 && e.target.value === obs[0]) return; if (obs.length > 1 && !e.target.value) return; save({ agenda_obs: e.target.value }, "Observação salva"); }} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} /> : (obs.join(" / ") || "—")}</td>
  </tr>;
}

function HistoricoNota({ notaId }: { notaId: string }) {
  const [open, setOpen] = useState(false);
  const { data = [] } = useQuery({
    queryKey: ["agendamentos", "historico", notaId], enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.from("historico").select("id, descricao, created_at, user_id").eq("entidade_id", notaId).order("created_at", { ascending: false }).limit(50);
      if (error) throw error;
      const ids = [...new Set((data ?? []).map((h) => h.user_id).filter(Boolean))] as string[];
      const { data: ps } = ids.length ? await supabase.from("profiles").select("id, nome, email").in("id", ids) : { data: [] as any[] };
      const nome = new Map((ps ?? []).map((p: any) => [p.id, p.nome || p.email]));
      return (data ?? []).map((h) => ({ ...h, autor: h.user_id ? nome.get(h.user_id) ?? "—" : "Sistema" }));
    },
  });
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><Button size="sm" variant="ghost" className="h-7" aria-label="Ver histórico"><History className="h-3.5 w-3.5" /></Button></PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-0">
        <div className="px-3 py-2 border-b text-sm font-semibold">Histórico da nota</div>
        <div className="max-h-72 overflow-auto divide-y text-xs">
          {data.map((h: any) => <div key={h.id} className="px-3 py-2"><div>{h.descricao}</div><div className="text-muted-foreground">{fmtDateTime(h.created_at)} · {h.autor}</div></div>)}
          {data.length === 0 && <div className="px-3 py-4 text-muted-foreground text-center">Sem alterações registradas.</div>}
        </div>
      </PopoverContent>
    </Popover>
  );
}
