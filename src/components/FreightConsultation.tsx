import { useSupplierNames } from "@/hooks/useSupplierNames";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Calculator, ChevronDown, Layers, Printer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { openConsulta } from "@/lib/consulta-store";
import { buildFreightSummary, groupFreightRows, calculationOf, currentFreightValue, loadOperationalExpenses, type FreightFinance, type FreightGroupLine, type FreightNote, type FreightSummary, type LoadExpenses } from "@/lib/finance-summary";
import { CARGA_STATUS_LABEL, fmtBRL, fmtKg, fmtNum } from "@/lib/format";
import { openReport, tableHtml } from "@/lib/print-report";
import { pickTable } from "@/lib/print-columns";
import { PrintColumnsDialog, usePrintColumns } from "@/components/PrintColumns";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { EditableFreight } from "@/components/ManualFreight";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const COMPANY = "TRANSPORTADORA DE CARGA MERIDA · CNPJ 33.146.732/0001-43 · Rua Deputado Paulo Ferraz, 810, Tancredo Neves, Teresina–PI";
const FREIGHT_SELECT = "nota_fiscal_id,valor_frete,valor_manual,estado_frete,previsao,calculo_id,calculos_frete(total,situacao,memoria,created_at)";
const INBOUND_NOTE_SELECT = "id,numero,fornecedor,cnpj_emissor,cliente,cnpj_destinatario,cidade,uf,peso,volumes,valor,status,carga_entrada_id";

async function financesFor(noteIds: string[]): Promise<FreightFinance[]> {
  const all: FreightFinance[] = [];
  for (let start = 0; start < noteIds.length; start += 200) {
    const ids = noteIds.slice(start, start + 200);
    const { data, error } = await supabase.from("financeiro").select(FREIGHT_SELECT).in("nota_fiscal_id", ids);
    if (error) throw error;
    all.push(...((data ?? []) as unknown as FreightFinance[]));
  }
  return all;
}

function useFinances(noteIds: string[], enabled = true) {
  const key = [...noteIds].sort().join(",");
  return useQuery({
    queryKey: ["consulta-fretes", key],
    enabled: enabled && noteIds.length > 0,
    queryFn: () => financesFor([...new Set(noteIds)]),
  });
}

function displaySummary(summary: FreightSummary, name: ReturnType<typeof useSupplierNames>): FreightSummary {
  return { ...summary, fornecedores: summary.fornecedores.map(g => ({ ...g, fornecedor: name(g.fornecedor, summary.notes.find(n => g.noteIds.includes(n.id))?.cnpj_emissor) })), notes: summary.notes.map(n => ({ ...n, fornecedor: name(n.fornecedor, n.cnpj_emissor) })) };
}

function pendingText(summary: FreightSummary) {
  return summary.pendentes ? `${summary.pendentes} NF${summary.pendentes > 1 ? "s" : ""} com cálculo pendente` : "";
}

function knownAmount(value: number, pending: number, total: number) {
  return total > 0 && pending === total ? "Cálculo pendente" : `${fmtBRL(value)}${pending ? " (parcial)" : ""}`;
}

function lineAmount(line: FreightGroupLine) {
  return line.frete == null ? "Cálculo pendente" : `${fmtBRL(line.frete)}${line.pendentes ? " (parcial)" : ""}`;
}

/** grupo_importacao of the consulted notes, so every freight consultation can join grouped notes on one line. */
function useImportGroups(noteIds: string[]) {
  const key = [...new Set(noteIds)].sort().join(",");
  return useQuery({
    queryKey: ["consulta-frete-grupos", key],
    enabled: noteIds.length > 1,
    queryFn: async () => {
      const ids = [...new Set(noteIds)], map: Record<string, string> = {};
      for (let start = 0; start < ids.length; start += 200) {
        const { data, error } = await supabase.from("notas_fiscais").select("id,grupo_importacao").in("id", ids.slice(start, start + 200)).not("grupo_importacao", "is", null);
        if (error) throw error;
        for (const row of data ?? []) if (row.grupo_importacao) map[row.id] = row.grupo_importacao;
      }
      return map;
    },
  });
}

const FREIGHT_PRINT_COLUMNS = [{ key: "nf", label: "Notas fiscais" }, { key: "fornecedor", label: "Fornecedor" }, { key: "cliente", label: "Cliente" }, { key: "cidade", label: "Cidade" }, { key: "peso", label: "Peso (kg)" }, { key: "volumes", label: "Volumes" }, { key: "frete", label: "Frete" }];
const FREIGHT_PRINT_KEYS = FREIGHT_PRINT_COLUMNS.map(column => column.key);
/** Column choice for the printed list of notes; totals and the supplier summary are always printed in full. */
const useFreightPrintColumns = () => usePrintColumns("frete-notas", FREIGHT_PRINT_COLUMNS);

function printSummary(title: string, meta: string[], summary: FreightSummary, columns: string[], expenses?: LoadExpenses, lines?: FreightGroupLine[]) {
  const pick = (head: string[], rows: (string | number)[][], widths: number[]) => { const t = pickTable(FREIGHT_PRINT_KEYS, columns, { head, rows, right: [4, 5, 6], widths }); return tableHtml(t.head, t.rows, t.right, t.widths); };
  const suppliers = tableHtml(["Fornecedor", "Notas fiscais", "Frete conhecido", "Cálculos pendentes"], summary.fornecedores.map(group => [group.fornecedor, group.notas, knownAmount(group.total, group.pendentes, group.notas), group.pendentes]), [1, 2, 3], [50, 15, 20, 15]);
  const uniq = (values: (string | null | undefined)[]) => [...new Set(values.map(v => v ?? "").filter(Boolean))].join(" / ") || "—";
  const notes = lines
    ? pick(["Notas fiscais", "Fornecedor", "Cliente", "Cidade", "Peso (kg)", "Volumes", "Frete"], lines.map(line => [line.rows.map(row => row.numero).join(", "), uniq(line.rows.map(row => row.fornecedor)), uniq(line.rows.map(row => row.cliente)), uniq(line.rows.map(row => `${row.cidade ?? "—"}/${row.uf ?? ""}`)), fmtNum(line.peso, 2), line.volumes, lineAmount(line)]), [16, 18, 21, 14, 10, 7, 14])
    : pick(["NF", "Fornecedor", "Cliente", "Cidade", "Peso (kg)", "Volumes", "Frete"], summary.notes.map(row => [row.numero, row.fornecedor ?? "—", row.cliente ?? "—", `${row.cidade ?? "—"}/${row.uf ?? ""}`, fmtNum(Number(row.peso ?? 0), 2), Number(row.volumes ?? 0), row.frete == null ? "Cálculo pendente" : fmtBRL(row.frete)]), [9, 20, 24, 15, 10, 7, 15]);
  const totals: (string | number)[][] = [
    ["Notas fiscais", summary.notas], ["Peso total", fmtKg(summary.peso)], ["Volumes totais", fmtNum(summary.volumes)],
    ["Frete das notas entregues", knownAmount(summary.entregue, summary.entreguesPendentes, summary.entregues)], ["Frete das notas ainda não entregues", knownAmount(summary.naoEntregue, summary.naoEntreguesPendentes, summary.naoEntregues)],
    ["Notas com cálculo pendente", summary.pendentes], [`Frete total previsto${summary.pendentes ? " (parcial)" : ""}`, knownAmount(summary.total, summary.pendentes, summary.notas)],
  ];
  if (expenses) {
    totals.push(["Descarga", fmtBRL(expenses.descarga)], ["Combustível", expenses.combustivel == null ? "Não registrado" : fmtBRL(expenses.combustivel)], ["Diárias", expenses.diarias == null ? "Não registrado" : fmtBRL(expenses.diarias)], [`Total de despesas registradas${expenses.faltantes.length ? " (parcial)" : ""}`, fmtBRL(expenses.total)], [`Resultado previsto após despesas registradas${summary.pendentes || expenses.faltantes.length ? " (parcial)" : ""}`, summary.pendentes === summary.notas && summary.notas > 0 ? "Cálculo pendente" : fmtBRL(expenses.resultado)]);
  }
  const body = `<h2>Resumo por fornecedor</h2>${suppliers}<h2>${lines ? "Relação das notas (agrupadas com frete somado)" : "Relação individual das notas"}</h2>${notes}<h2>Totalizações</h2>${tableHtml(["Indicador", "Valor"], totals, [1], [70, 30])}<p><b>Documento interno.</b> Valores previstos não representam, por si só, liberação para cobrança.</p>`;
  return openReport("RELATÓRIO FINANCEIRO INTERNO", [COMPANY, title, ...meta], body);
}

function NoteButton({ row, onOpen }: { row: FreightSummary["notes"][number]; onOpen?: () => void }) {
  return <button type="button" className="font-mono underline decoration-dotted underline-offset-2 hover:text-primary" onClick={(event) => { event.stopPropagation(); onOpen?.(); openConsulta({ kind: "nota", id: row.id }); }}>{row.numero}</button>;
}

function SupplierTable({ summary, onOpenNote }: { summary: FreightSummary; onOpenNote?: () => void }) {
  return <div className="space-y-2">
    {summary.fornecedores.map(group => <details key={group.key} className="rounded-md border px-3 py-2">
      <summary className="cursor-pointer text-sm flex flex-wrap gap-2 items-center"><span className="font-medium flex-1">{group.fornecedor}</span><span>{group.notas} NF{group.notas > 1 ? "s" : ""}</span><b>{knownAmount(group.total, group.pendentes, group.notas)}</b>{group.pendentes > 0 && <span className="text-xs text-warning-tint-foreground">{group.pendentes} pendente{group.pendentes > 1 ? "s" : ""}</span>}</summary>
      <ul className="mt-2 border-t pt-2 grid sm:grid-cols-2 gap-1 text-xs">{summary.notes.filter(row => group.noteIds.includes(row.id)).map(row => <li key={row.id} className="flex gap-2 items-center"><NoteButton row={row} onOpen={onOpenNote} /><span className="truncate flex-1" title={row.cliente ?? ""}>{row.cliente}</span><span>{row.frete == null ? "Pendente" : fmtBRL(row.frete)}</span></li>)}</ul>
    </details>)}
  </div>;
}

function NotesTable({ summary, onOpenNote }: { summary: FreightSummary; onOpenNote?: () => void }) {
  return <div className="overflow-auto rounded-md border"><table className="table-erp w-full min-w-[850px]"><thead><tr><th>NF</th><th>Fornecedor</th><th>Cliente</th><th>Cidade</th><th className="text-right">Peso</th><th className="text-right">Vol.</th><th className="text-right">Frete</th></tr></thead><tbody>
    {summary.notes.map(row => <tr key={row.id}><td><NoteButton row={row} onOpen={onOpenNote} /></td><td>{row.fornecedor}</td><td>{row.cliente}</td><td>{row.cidade}/{row.uf}</td><td className="text-right">{fmtNum(Number(row.peso ?? 0), 2)}</td><td className="text-right">{fmtNum(Number(row.volumes ?? 0))}</td><td className="text-right">{row.frete == null ? <span className="text-warning-tint-foreground">Cálculo pendente</span> : <EditableFreight items={[row]}>{fmtBRL(row.frete)}</EditableFreight>}</td></tr>)}
  </tbody></table></div>;
}

function GroupedNotesTable({ lines, onOpenNote }: { lines: FreightGroupLine[]; onOpenNote?: () => void }) {
  const uniq = (values: (string | null | undefined)[]) => [...new Set(values.map(v => v ?? "").filter(Boolean))].join(" / ");
  return <div className="overflow-auto rounded-md border"><table className="table-erp w-full min-w-[850px]"><thead><tr><th>Notas fiscais</th><th>Fornecedor</th><th>Cliente</th><th>Cidade</th><th className="text-right">Peso</th><th className="text-right">Vol.</th><th className="text-right">Frete</th></tr></thead><tbody>
    {lines.map(line => <tr key={line.key}><td className="!whitespace-normal"><span className="flex flex-wrap gap-x-2 items-center">{line.rows.map(row => <NoteButton key={row.id} row={row} onOpen={onOpenNote} />)}{line.rows.length > 1 && <span className="text-[10px] text-muted-foreground">{line.rows.length} notas agrupadas</span>}</span></td>
      <td>{uniq(line.rows.map(row => row.fornecedor))}</td><td>{uniq(line.rows.map(row => row.cliente))}</td><td>{uniq(line.rows.map(row => `${row.cidade ?? ""}/${row.uf ?? ""}`))}</td>
      <td className="text-right">{fmtNum(line.peso, 2)}</td><td className="text-right">{fmtNum(line.volumes)}</td>
      <td className="text-right font-semibold" title={line.rows.length > 1 ? line.rows.map(row => `NF ${row.numero}: ${row.frete == null ? "pendente" : fmtBRL(row.frete)}`).join(" + ") : undefined}>{line.frete == null ? <span className="text-warning-tint-foreground font-medium">Cálculo pendente</span> : <EditableFreight items={line.rows} className="font-semibold">{lineAmount(line)}</EditableFreight>}</td></tr>)}
  </tbody></table></div>;
}

function GeneralTotals({ summary }: { summary: FreightSummary }) {
  return <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
    <div className="rounded-md border p-2"><div className="text-xs text-muted-foreground">Notas selecionadas</div><b>{summary.notas}</b></div>
    <div className="rounded-md border p-2"><div className="text-xs text-muted-foreground">Peso total</div><b>{fmtKg(summary.peso)}</b></div>
    <div className="rounded-md border p-2"><div className="text-xs text-muted-foreground">Volumes totais</div><b>{fmtNum(summary.volumes)}</b></div>
    <div className="rounded-md border border-primary/40 bg-primary/5 p-2"><div className="text-xs text-muted-foreground">Frete total previsto{summary.pendentes ? " · parcial" : ""}</div><b className="text-lg text-primary">{knownAmount(summary.total, summary.pendentes, summary.notas)}</b></div>
  </div>;
}

function FreightSummaryBody({ title, meta, summary: originalSummary, expenses, onOpenNote }: { title: string; meta: string[]; summary: FreightSummary; expenses?: LoadExpenses; onOpenNote?: () => void }) {
  const supplierName = useSupplierNames();
  const summary = displaySummary(originalSummary, supplierName);
  const groups = useImportGroups(summary.notes.map(row => row.id));
  const lines = useMemo(() => groupFreightRows(summary.notes, id => groups.data?.[id]), [summary.notes, groups.data]);
  const hasGroups = lines.some(line => line.rows.length > 1);
  const [separado, setSeparado] = useState(false);
  const agrupado = hasGroups && !separado;
  const printCols = useFreightPrintColumns();
  return <div className="space-y-3">
    <GeneralTotals summary={summary} />
    {summary.pendentes > 0 && <p role="status" className="rounded-md border border-warning/40 bg-warning/10 p-2 text-sm text-warning-tint-foreground"><AlertTriangle className="inline h-4 w-4 mr-1" />{pendingText(summary)}. O total apresentado é parcial e não trata pendências como zero.</p>}
    <section><h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">Subtotal por fornecedor</h3><SupplierTable summary={summary} onOpenNote={onOpenNote} /></section>
    <section><div className="mb-2 flex flex-wrap items-center gap-2"><h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex-1">Notas fiscais{agrupado ? " · agrupadas com frete somado" : ""}</h3>
      {hasGroups && <Button size="sm" variant="outline" className="h-7" onClick={() => setSeparado(!separado)}><Layers className="h-3.5 w-3.5 mr-1" />{separado ? "Ver agrupado" : "Ver separado"}</Button>}</div>
      {agrupado ? <GroupedNotesTable lines={lines} onOpenNote={onOpenNote} /> : <NotesTable summary={summary} onOpenNote={onOpenNote} />}</section>
    {expenses && <Expenses summary={summary} expenses={expenses} />}
    {!expenses && <div className="flex flex-wrap justify-end gap-2"><PrintColumnsDialog cols={printCols} /><Button variant="outline" disabled={!summary.notas} onClick={() => printCols.ask(() => printSummary(title, meta, summary, printCols.selected, undefined, agrupado ? lines : undefined))}><Printer className="h-4 w-4 mr-1" />Imprimir / PDF</Button></div>}
  </div>;
}

function Expenses({ summary, expenses }: { summary: FreightSummary; expenses: LoadExpenses }) {
  return <section className="rounded-md border p-3"><h3 className="font-semibold mb-2">Despesas operacionais e resultado previsto</h3><div className="grid sm:grid-cols-2 gap-x-6 text-sm">
    <div>Descarga: <b>{fmtBRL(expenses.descarga)}</b></div><div>Combustível: <b>{expenses.combustivel == null ? "Não registrado" : fmtBRL(expenses.combustivel)}</b></div>
    <div>Diárias: <b>{expenses.diarias == null ? "Não registrado" : fmtBRL(expenses.diarias)}</b></div><div>Total de despesas registradas: <b>{fmtBRL(expenses.total)}</b></div>
    <div>Frete das notas entregues: <b>{knownAmount(summary.entregue, summary.entreguesPendentes, summary.entregues)}</b></div><div>Frete das notas não entregues: <b>{knownAmount(summary.naoEntregue, summary.naoEntreguesPendentes, summary.naoEntregues)}</b></div>
  </div><div className="mt-2 border-t pt-2 font-semibold">Resultado previsto após despesas registradas: {summary.pendentes === summary.notas && summary.notas > 0 ? "Cálculo pendente" : fmtBRL(expenses.resultado)}</div>
  {(summary.pendentes > 0 || expenses.faltantes.length > 0) && <p className="text-xs text-warning-tint-foreground mt-1">Resultado parcial: {summary.pendentes > 0 ? "há fretes pendentes" : ""}{summary.pendentes > 0 && expenses.faltantes.length ? "; " : ""}{expenses.faltantes.length ? `despesas não informadas: ${expenses.faltantes.join(", ")}` : ""}.</p>}</section>;
}

export function ConsultaFreteDialog({ open, onOpenChange, notes, loadIds, title = "Consulta de Frete" }: { open: boolean; onOpenChange: (open: boolean) => void; notes?: FreightNote[]; loadIds?: string[]; title?: string }) {
  const { canFinance } = useAuth();
  const inbound = useQuery({
    queryKey: ["consulta-frete-entradas", [...(loadIds ?? [])].sort().join(",")],
    enabled: open && canFinance && !!loadIds?.length,
    queryFn: async () => {
      const all: FreightNote[] = [];
      for (let start = 0; start < (loadIds?.length ?? 0); start += 100) {
        const ids = loadIds!.slice(start, start + 100);
        const { data, error } = await supabase.from("notas_fiscais").select(INBOUND_NOTE_SELECT).in("carga_entrada_id", ids).order("numero");
        if (error) throw error;
        all.push(...((data ?? []) as FreightNote[]));
      }
      return all;
    },
  });
  const resolved = notes ?? inbound.data ?? [];
  const finances = useFinances(resolved.map(note => note.id), open && canFinance && (notes !== undefined || !inbound.isPending));
  const summary = useMemo(() => buildFreightSummary(resolved, finances.data ?? []), [resolved, finances.data]);
  if (!canFinance) return null;
  const loading = (!!loadIds?.length && inbound.isPending) || (resolved.length > 0 && finances.isPending);
  const error = inbound.error ?? finances.error;
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
    <DialogHeader><DialogTitle className="flex items-center gap-2"><Calculator className="h-5 w-5" />{title}</DialogTitle></DialogHeader>
    {loading ? <p className="text-sm">Carregando cálculos…</p> : error ? <p role="alert" className="text-sm text-destructive-ink">Não foi possível consultar os fretes: {error.message}</p> : <FreightSummaryBody title={title} meta={[`Consulta solicitada pelo usuário autorizado`, `Quantidade de notas: ${summary.notas}`]} summary={summary} onOpenNote={() => onOpenChange(false)} />}
  </DialogContent></Dialog>;
}

function memoryNumber(memory: Record<string, unknown>, key: string): number | null {
  const value = memory[key];
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function FreightLine({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between gap-4 text-sm"><span className="text-muted-foreground">{label}</span><span className="font-medium text-right">{value}</span></div>;
}

/** Notes imported together (same grupo_importacao): each keeps its own calculation; the group shows only their sum. */
function FreteAgrupado({ notaId, grupo }: { notaId: string; grupo: string }) {
  const notesQuery = useQuery({
    queryKey: ["consulta-frete-grupo", grupo],
    queryFn: async () => {
      const { data, error } = await supabase.from("notas_fiscais").select(INBOUND_NOTE_SELECT).eq("grupo_importacao", grupo).order("numero");
      if (error) throw error;
      return (data ?? []) as unknown as FreightNote[];
    },
  });
  const ids = useMemo(() => (notesQuery.data ?? []).map(note => note.id), [notesQuery.data]);
  const finances = useFinances(ids, ids.length > 1);
  const summary = useMemo(() => buildFreightSummary(notesQuery.data ?? [], finances.data ?? []), [notesQuery.data, finances.data]);
  if (ids.length < 2) return null;
  return <section className="border-t pt-3 mt-3" data-testid="frete-agrupado">
    <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">Frete das notas agrupadas ({summary.notas})</h3>
    {notesQuery.error || finances.error ? <p role="alert" className="text-sm text-destructive-ink">Não foi possível consultar o frete do agrupamento.</p> : finances.isPending ? <p className="text-sm text-muted-foreground">Carregando…</p> : <div className="rounded-md border bg-muted/30 p-3 space-y-1">
      {summary.notes.map(row => <div key={row.id} className="flex justify-between gap-3 text-sm">
        <span className="text-muted-foreground">{row.id === notaId ? <span className="font-mono font-semibold text-foreground">NF {row.numero} (esta nota)</span> : <>NF <NoteButton row={row} /></>}</span>
        <span className="font-medium text-right">{row.frete == null ? <span className="text-warning-tint-foreground">Cálculo pendente</span> : <EditableFreight items={[row]}>{fmtBRL(row.frete)}</EditableFreight>}</span>
      </div>)}
      <div className="border-t mt-2 pt-2 flex justify-between items-center"><span className="font-semibold">Frete somado do agrupamento{summary.pendentes && summary.pendentes < summary.notas ? " (parcial)" : ""}</span><span className="text-xl font-bold text-primary">{summary.pendentes === summary.notas ? "Cálculo pendente" : fmtBRL(summary.total)}</span></div>
      {summary.pendentes > 0 && summary.pendentes < summary.notas && <p className="text-[11px] text-warning-tint-foreground">{pendingText(summary)}; a soma considera só as notas já calculadas.</p>}
    </div>}
  </section>;
}

export function InformacoesFrete({ notaId, grupoImportacao }: { notaId: string; grupoImportacao?: string | null }) {
  const { canFinance } = useAuth();
  const query = useFinances([notaId], canFinance);
  if (!canFinance) return null;
  const finance = query.data?.[0] ?? null;
  const calc = calculationOf(finance);
  const value = currentFreightValue(finance);
  const memory = (calc?.memoria ?? {}) as Record<string, unknown>;
  const rules = (memory.regras_aplicadas ?? {}) as Record<string, any>;
  const faixa = (memory.faixa ?? null) as Record<string, any> | null;
  const method = rules.metodo === "faixas" ? "Frete por faixa de quilometragem" : rules.metodo === "kg" ? "Tarifa por quilo" : rules.metodo === "tonelada" ? "Tarifa por tonelada" : rules.metodo === "percentual" ? "Percentual sobre o valor da NF" : rules.metodo === "fixo" ? "Valor fixo por NF" : null;
  const tariff = memoryNumber(memory, "tarifa");
  const base = memoryNumber(memory, "base"), adValorem = memoryNumber(memory, "ad_valorem"), extras = memoryNumber(memory, "adicionais"), taxes = memoryNumber(memory, "tributos");
  const subtotal = base != null ? base + (adValorem ?? 0) + (extras ?? 0) : null;
  const steps = Array.isArray(memory.passos) ? memory.passos as Record<string, any>[] : [];
  const taxSteps = steps.filter(step => step.tipo === "icms" || step.tipo === "iss");
  return <><Collapsible className="border-t pt-3 mt-3"><CollapsibleTrigger className="group flex w-full items-center gap-2 text-left"><Calculator className="h-4 w-4 text-primary" /><h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex-1">Informações de Frete</h3><span className="text-sm font-semibold">{query.isPending ? "Carregando…" : value == null ? "Cálculo pendente" : fmtBRL(value)}</span><ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" /></CollapsibleTrigger>
    <CollapsibleContent className="pt-3"><div className="rounded-md border bg-muted/30 p-3 space-y-1">
      {query.error ? <p role="alert" className="text-sm text-destructive-ink">Não foi possível consultar o frete.</p> : value == null ? <div className="text-sm"><b>Cálculo Pendente</b><p className="text-muted-foreground">{String(memory.erro ?? (calc?.situacao === "aguardando_distancia" ? "Quilometragem do destino não informada." : "Cadastre ou selecione a tabela de frete e complete os dados necessários."))}</p></div> : <>
        {method && <FreightLine label="Método de cálculo" value={method} />}
        {memory.tabela != null && <FreightLine label="Tabela / versão" value={`${String(memory.tabela)}${memory.versao != null ? ` · v${String(memory.versao)}` : ""}`} />}
        {memoryNumber(memory, "distancia") != null && <FreightLine label="Quilometragem considerada" value={`${fmtNum(memoryNumber(memory, "distancia"))} km`} />}
        {faixa && <FreightLine label="Faixa de quilometragem" value={`${fmtNum(Number(faixa.inicio ?? 0))} a ${fmtNum(Number(faixa.fim ?? 0))} km`} />}
        {memoryNumber(memory, "peso_devolvido") != null && <>
          <FreightLine label="Peso fiscal original" value={fmtKg(memoryNumber(memory, "peso_original"))} />
          <FreightLine label="Peso devolvido" value={`− ${fmtKg(memoryNumber(memory, "peso_devolvido"))}`} />
        </>}
        <FreightLine label={memoryNumber(memory, "peso_devolvido") != null ? "Peso líquido para cobrança" : "Peso considerado"} value={fmtKg(memoryNumber(memory, "peso"))} />
        {memoryNumber(memory, "total_original") != null && <>
          <FreightLine label="Frete original (sem devolução)" value={fmtBRL(memoryNumber(memory, "total_original"))} />
          <FreightLine label="Ajuste por devolução" value={fmtBRL(memoryNumber(memory, "ajuste_devolucao"))} />
        </>}
        {tariff != null && <FreightLine label="Tarifa aplicada" value={rules.metodo === "percentual" || (rules.metodo === "faixas" && faixa?.unidade === "percentual") ? `${fmtNum(tariff, 4)}% sobre o valor da NF` : `${fmtBRL(tariff)}${rules.metodo === "kg" ? " / kg" : rules.metodo === "tonelada" ? " / ton" : rules.metodo === "faixas" ? ` / ${String(faixa?.unidade ?? "")}` : ""}`} />}
        {base != null && <FreightLine label="Frete base" value={fmtBRL(base)} />}
        {adValorem != null && adValorem !== 0 && <FreightLine label="Ad valorem" value={fmtBRL(adValorem)} />}
        {extras != null && extras !== 0 && <FreightLine label="Taxas e adicionais" value={fmtBRL(extras)} />}
        {subtotal != null && ((adValorem ?? 0) !== 0 || (extras ?? 0) !== 0 || (taxes ?? 0) !== 0) && <FreightLine label="Subtotal" value={fmtBRL(subtotal)} />}
        {taxSteps.map((step, index) => <FreightLine key={`${String(step.nome)}-${index}`} label={String(step.nome ?? step.tipo ?? "Imposto")} value={fmtBRL(Number(step.valor ?? 0))} />)}
        {!taxSteps.length && taxes != null && taxes !== 0 && <FreightLine label="Impostos" value={fmtBRL(taxes)} />}
        <div className="border-t mt-2 pt-2 flex justify-between items-center"><span className="font-semibold">Frete total previsto</span><span className="text-xl font-bold text-primary"><EditableFreight items={[{ id: notaId, finance }]}>{fmtBRL(value)}</EditableFreight></span></div>
        <p className="text-[11px] text-muted-foreground">Consulta interna. A liberação para cobrança continua condicionada à confirmação da entrega.</p>
      </>}
    </div></CollapsibleContent>
  </Collapsible>{grupoImportacao ? <FreteAgrupado notaId={notaId} grupo={grupoImportacao} /> : null}</>;
}

export function ResumoFinanceiroCarga({ carga, notas }: { carga: any; notas: FreightNote[] }) {
  const supplierName = useSupplierNames();
  const { canFinance } = useAuth();
  const finances = useFinances(notas.map(note => note.id), canFinance);
  const summary = useMemo(() => displaySummary(buildFreightSummary(notas, finances.data ?? []), supplierName), [notas, finances.data, supplierName]);
  const expenses = useMemo(() => loadOperationalExpenses(carga, notas, summary.total), [carga, notas, summary.total]);
  const printCols = useFreightPrintColumns();
  if (!canFinance) return null;
  const meta = [`Carga #${carga.numero}`, `Motorista: ${carga.motoristas?.nome ?? "—"}`, `Veículo / placa: ${carga.placa || carga.veiculos?.placa || "—"}${carga.veiculos?.modelo ? ` · ${carga.veiculos.modelo}` : ""}`, `Data: ${carga.data_prevista_saida ? String(carga.data_prevista_saida).split("-").reverse().join("/") : "—"}`, `Status: ${CARGA_STATUS_LABEL[carga.status] ?? carga.status ?? "—"}`, `Entregas: ${summary.entregues} entregues · ${summary.naoEntregues} não entregues`];
  return <section className="border-t pt-3 mt-3"><div className="flex flex-wrap items-center gap-2 mb-3"><h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex-1">Resumo Financeiro da Carga</h3><PrintColumnsDialog cols={printCols} /><Button size="sm" variant="outline" disabled={!summary.notas || finances.isPending || !!finances.error} onClick={() => printCols.ask(() => printSummary(`Carga #${carga.numero}`, meta, summary, printCols.selected, expenses))}><Printer className="h-4 w-4 mr-1" />Imprimir Resumo Financeiro</Button></div>
    {finances.isPending && notas.length ? <p className="text-sm">Carregando cálculos…</p> : finances.error ? <p role="alert" className="text-sm text-destructive-ink">Não foi possível consultar os fretes: {finances.error.message}</p> : <FreightSummaryBody title={`Carga #${carga.numero}`} meta={meta} summary={summary} expenses={expenses} />}
    <p className="text-[11px] text-muted-foreground mt-2">O mapa de carregamento operacional continua sem valores de frete. Notas entregues são parcela do total previsto, não receita adicional.</p>
  </section>;
}
