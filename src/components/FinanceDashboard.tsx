import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";

/** Bar colour per billing stage; each theme sets these in src/styles.css (yellow pending, green received in the Executive themes). */
/** Small status marker on the indicators (hidden in the classic theme, which keeps its original look). */
const KPI_MARK: Record<string, string> = { pendente: "var(--chart-pending)", recebido: "var(--chart-received)", rnc: "var(--chart-pending)", rc: "var(--chart-pending)", rr: "var(--chart-received)" };
const STAGE_FILL: Record<string, string> = { pendente: "var(--chart-pending)", enviado: "var(--chart-sent)", recebido: "var(--chart-received)", previsto: "var(--chart-forecast)" };
import { ArrowDown, ArrowUp, FileDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NotaLink } from "@/components/Consulta";
import { useSupplierNames } from "@/hooks/useSupplierNames";
import { useClientAliases } from "@/hooks/useClientAliases";
import { inPeriod, monthRange, supplierKey, type Cobranca, type FinRow, type Item, type Pagamento } from "@/lib/billing";
import type { PaymentAllocation } from "@/lib/billing-documents";
import { buildLines, filterRecibos, indicators, loadResults, monthlySeries, NO_FILTERS, pendencias, PENDENCIA_GRUPOS, supplierSummary, type DashFilters, type DashLine, type DashNote, type LoadRow, type Recibo, type SupplierRow } from "@/lib/finance-dashboard";
import { RECEIPT_STATUS } from "@/lib/office-mobile";
import { fmtBRL, fmtDate, fmtNum } from "@/lib/format";
import { tabularPdf, downloadBlob } from "@/lib/occurrence-pdf";

const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Fortaleza" });
const d = (v: string | null | undefined) => (v ? fmtDate(v.slice(0, 10) + "T12:00") : "—");
const mesLabel = (m: string) => m.split("-").reverse().join("/");
const STAGE: Record<string, string> = { pendente: "Pendente de envio", enviada: "Enviada para cobrança", paga: "Paga", previsto: "Prevista (não entregue)" };
type Ref = "entrega" | "envio" | "recebimento";
type Report = { title: string; headers: string[]; rows: string[][]; totals: string[] };
type Data = { items: any[]; cobrancas: any[]; pagamentos: any[]; docs: Map<string, any>; allocations: PaymentAllocation[] };

function useDashboardExtras() {
  return useQuery({
    queryKey: ["finance-dashboard-extras"],
    queryFn: async () => {
      const [rec, loads, dev] = await Promise.all([
        supabase.from("recibos_descarga_cliente").select("id,numero,cliente,data_descarga,valor,situacao,cobrado_em,recebido_em,cancelado,recibo_descarga_cliente_notas(nota_id)").order("numero", { ascending: false }),
        supabase.from("cargas").select("id,numero,placa,data_saida,data_prevista_saida,mapa_registro,situacao,motoristas:motorista_id(nome),veiculos:veiculo_id(placa)").neq("situacao", "excluida").order("numero", { ascending: false }),
        supabase.from("devolucoes").select("id,controle,fornecedor,cliente,created_at,documental").eq("documental", "pendente"),
      ]);
      if (rec.error) throw rec.error; if (loads.error) throw loads.error;
      const recibos: Recibo[] = (rec.data as any[]).map((r) => ({ ...r, valor: Number(r.valor), notas: (r.recibo_descarga_cliente_notas ?? []).map((n: any) => n.nota_id) }));
      const cargas: LoadRow[] = (loads.data as any[]).map((c) => ({ id: c.id, numero: c.numero, motorista: c.motoristas?.nome ?? "Não informado", veiculo: c.veiculos?.placa ?? c.placa ?? "Não informado", data: (c.mapa_registro?.data as string | undefined) || c.data_saida?.slice(0, 10) || c.data_prevista_saida || null, registro: c.mapa_registro ?? null }));
      // Returns are office-only: a finance-only profile simply sees none here.
      return { recibos, cargas, devolucoes: (dev.data ?? []) as any[] };
    },
  });
}

export function FinanceDashboard({ rows, data, onSupplier }: { rows: (FinRow & { raw: any })[]; data: Data; onSupplier: (key: string) => void }) {
  const supplierName = useSupplierNames();
  const alias = useClientAliases();
  const { data: extra, error } = useDashboardExtras();
  const [f, setF] = useState<DashFilters>(NO_FILTERS);
  const [ref, setRef] = useState<Ref>("entrega");
  const [sort, setSort] = useState<{ k: keyof SupplierRow; asc: boolean }>({ k: "saldo", asc: false });
  const [detail, setDetail] = useState<string>("");
  const [pendGroup, setPendGroup] = useState<string>("");
  const [reportKey, setReportKey] = useState("geral");
  const set = (patch: Partial<DashFilters>) => setF((old) => ({ ...old, ...patch }));

  const notes: DashNote[] = useMemo(() => rows.map((r) => { const n = r.raw.notas_fiscais; return { ...r, nota_id: n?.id ?? r.id, numero: String(n?.numero ?? "—"), cliente: alias(n?.cliente, n?.cnpj_destinatario) || "—", cidade: [n?.destino_entrega_cidade || n?.cidade, n?.destino_entrega_uf || n?.uf].filter(Boolean).join(" / ") || "—", carga_id: n?.carga_id ?? null, semDocumento: !data.docs.get(n?.id)?.numero }; }), [rows, data.docs, alias]);
  const cargas = extra?.cargas ?? [];
  const cargaNumero = useMemo(() => new Map(cargas.map((c) => [c.id, c.numero])), [cargas]);
  const nameOf = (l: { fornecedor_nome: string; fornecedor_id: string | null }) => supplierName(l.fornecedor_nome, null, l.fornecedor_id ?? undefined);
  const options = useMemo(() => ({
    fornecedores: [...new Map(notes.map((n) => [supplierKey(n), nameOf(n)])).entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR")),
    clientes: [...new Set(notes.map((n) => n.cliente))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    cidades: [...new Set(notes.map((n) => n.cidade))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [notes, supplierName]);

  const lines = useMemo(() => buildLines(notes, data.items as Item[], data.cobrancas as Cobranca[], data.pagamentos as Pagamento[], f, data.allocations), [notes, data, f]);
  const recibos = useMemo(() => filterRecibos(extra?.recibos ?? [], notes, f), [extra, notes, f]);
  const k = useMemo(() => indicators(lines, recibos, f), [lines, recibos, f]);
  const sup = useMemo(() => supplierSummary(lines), [lines]);
  const loads = useMemo(() => loadResults(cargas, lines, f), [cargas, lines, f]);
  const series = useMemo(() => monthlySeries(lines, loads, f, 12, today()), [lines, loads, f]);
  const pend = useMemo(() => pendencias(lines, recibos, f.fornecedor || f.cliente || f.cidade || f.carga || f.situacao ? [] : extra?.devolucoes ?? [], today()), [lines, recibos, extra, f]);
  const period = f.de || f.ate ? `${f.de ? d(f.de) : "início"} a ${f.ate ? d(f.ate) : "hoje"}` : "todo o período";
  const supRows = [...sup.rows].sort((a, b) => { const x = a[sort.k], y = b[sort.k]; const c = typeof x === "number" && typeof y === "number" ? x - y : nameOf({ fornecedor_nome: String(a.nome), fornecedor_id: a.key.startsWith("nome:") ? null : a.key }).localeCompare(nameOf({ fornecedor_nome: String(b.nome), fornecedor_id: b.key.startsWith("nome:") ? null : b.key }), "pt-BR"); return sort.asc ? c : -c; });
  const supName = (r: SupplierRow) => nameOf({ fornecedor_nome: r.nome, fornecedor_id: r.key.startsWith("nome:") ? null : r.key });

  // "Período por" chooses which date places a note inside the period in the record lists and reports.
  const inRef = (l: DashLine) => (!f.de && !f.ate) || (ref === "entrega" ? inPeriod(l.note.data_entrega, f.de, f.ate) : ref === "envio" ? inPeriod(l.cobranca?.enviada_em, f.de, f.ate) : l.recebidoPeriodo > 0);
  const detailSets: Record<string, { label: string; lines: DashLine[] }> = {
    pendente: { label: "Fretes pendentes de envio para cobrança", lines: lines.filter((l) => l.stage === "pendente") },
    enviado: { label: "Fretes enviados para cobrança e ainda não recebidos", lines: lines.filter((l) => l.stage === "enviada") },
    recebido: { label: `Fretes recebidos (${period})`, lines: lines.filter((l) => l.recebidoPeriodo > 0) },
    aReceber: { label: "Total de fretes a receber", lines: lines.filter((l) => l.stage === "pendente" || l.stage === "enviada") },
    previsto: { label: "Frete previsto das notas ainda não entregues", lines: lines.filter((l) => l.stage === "previsto") },
    periodo: { label: `Notas no período (${period}) por data de ${ref}`, lines: lines.filter(inRef) },
  };
  const noteHeaders = ["Fornecedor", "NF", "Cliente", "Cidade", "Carga", "Entrega", "Cobrança", "Envio", "Situação", "Frete", "Em aberto", "Recebido"];
  const noteRow = (l: DashLine) => [nameOf(l.note), l.note.numero, l.note.cliente, l.note.cidade, l.note.carga_id ? `#${cargaNumero.get(l.note.carga_id) ?? "—"}` : "—", d(l.note.data_entrega), l.cobranca ? `#${l.cobranca.numero}` : "—", d(l.cobranca?.enviada_em), STAGE[l.stage] ?? l.stage, l.note.calculado || l.cobranca ? fmtBRL(l.valor) : "Cálculo pendente", fmtBRL(l.aberto), fmtBRL(l.recebidoPeriodo)];
  const noteTotals = (ls: DashLine[]) => [`${ls.length} notas`, "", "", "", "", "", "", "", "", fmtBRL(ls.reduce((s, l) => s + l.valor, 0)), fmtBRL(ls.reduce((s, l) => s + l.aberto, 0)), fmtBRL(ls.reduce((s, l) => s + l.recebidoPeriodo, 0))];
  const notesReport = (title: string, ls: DashLine[]): Report => ({ title, headers: noteHeaders, rows: ls.map(noteRow), totals: noteTotals(ls) });
  const kpis: [string, string, { valor: number; qtd: number; semCalculo?: number }, string, string][] = [
    ["pendente", "Fretes pendentes de envio", k.pendente, "notas", "Saldo atual"],
    ["enviado", "Enviados, ainda não recebidos", k.enviado, "notas", "Saldo atual"],
    ["recebido", "Fretes recebidos", k.recebido, "notas", period],
    ["aReceber", "Total de fretes a receber", k.aReceber, "notas", "Pendentes + enviados"],
    ["previsto", "Previsto — notas não entregues", k.previsto, "notas", "Fora do total a receber"],
    ["rnc", "Recibos de descarga não cobrados", k.reciboNaoCobrado, "recibos", "Saldo atual"],
    ["rc", "Recibos cobrados, não recebidos", k.reciboCobrado, "recibos", "Saldo atual"],
    ["rr", "Recibos de descarga recebidos", k.reciboRecebido, "recibos", period],
  ];
  const reports: Record<string, { label: string; build: () => Report }> = {
    geral: { label: "Resumo financeiro geral", build: () => ({ title: "Resumo financeiro geral", headers: ["Indicador", "Referência", "Registros", "Valor"], rows: kpis.map(([, label, v, unit, hint]) => [label, hint, `${fmtNum(v.qtd)} ${unit}`, fmtBRL(v.valor)]), totals: ["Total de fretes a receber", "Pendentes + enviados", `${fmtNum(k.aReceber.qtd)} notas`, fmtBRL(k.aReceber.valor)] }) },
    fornecedor: { label: "Resumo por fornecedor", build: () => ({ title: "Resumo financeiro por fornecedor", headers: ["Fornecedor", "Notas pendentes", "Pendente de envio", "Enviado para cobrança", "Recebido no período", "Saldo a receber", "Previsto (não entregue)"], rows: supRows.map((r) => [supName(r), fmtNum(r.pendNotas), fmtBRL(r.pendValor), fmtBRL(r.enviado), fmtBRL(r.recebido), fmtBRL(r.saldo), fmtBRL(r.previsto)]), totals: ["Total geral", fmtNum(sup.total.pendNotas), fmtBRL(sup.total.pendValor), fmtBRL(sup.total.enviado), fmtBRL(sup.total.recebido), fmtBRL(sup.total.saldo), fmtBRL(sup.total.previsto)] }) },
    pendente: { label: "Valores pendentes de envio", build: () => notesReport("Valores pendentes de envio para cobrança", detailSets["pendente"]!.lines) },
    enviado: { label: "Valores enviados para cobrança", build: () => notesReport("Valores enviados para cobrança", detailSets["enviado"]!.lines) },
    recebido: { label: "Valores recebidos", build: () => notesReport("Valores recebidos", detailSets["recebido"]!.lines) },
    previsto: { label: "Fretes previstos (não entregues)", build: () => notesReport("Fretes previstos de notas não entregues", detailSets["previsto"]!.lines) },
    recibos: { label: "Recibos de descarga", build: () => ({ title: "Recibos de descarga no cliente", headers: ["Nº", "Cliente", "Data da descarga", "Notas vinculadas", "Situação", "Cobrado em", "Recebido em", "Valor"], rows: recibos.map((r) => [String(r.numero), r.cliente || "—", d(r.data_descarga), String(r.notas.length), RECEIPT_STATUS[r.situacao] ?? r.situacao, d(r.cobrado_em), d(r.recebido_em), fmtBRL(r.valor)]), totals: [`${recibos.length} recibos`, "", "", "", "", "", "", fmtBRL(recibos.reduce((s, r) => s + r.valor, 0))] }) },
    cargas: { label: "Resultado operacional por carga", build: () => ({ title: "Resultado operacional por carga (não é lucro líquido)", headers: ["Carga", "Motorista", "Veículo", "Frete previsto", "Frete entregue", "Recebido", "Descarga", "Combustível", "Diárias", "Total despesas", "Resultado previsto", "Resultado apurado", "Situação"], rows: loads.map((c) => [`#${c.numero}`, c.motorista, c.veiculo, fmtBRL(c.previsto), fmtBRL(c.concluido), fmtBRL(c.recebido), c.descarga === null ? "Não lançado" : fmtBRL(c.descarga), c.combustivel === null ? "Não lançado" : fmtBRL(c.combustivel), c.diarias === null ? "Não lançado" : fmtBRL(c.diarias), fmtBRL(c.despesas), fmtBRL(c.resultadoPrevisto), fmtBRL(c.resultadoApurado), c.parcial ? "Parcial" : "Completo"]), totals: [`${loads.length} cargas`, "", "", ...(["previsto", "concluido", "recebido"] as const).map((x) => fmtBRL(loads.reduce((s, c) => s + c[x], 0))), fmtBRL(loads.reduce((s, c) => s + (c.descarga ?? 0), 0)), fmtBRL(loads.reduce((s, c) => s + (c.combustivel ?? 0), 0)), fmtBRL(loads.reduce((s, c) => s + (c.diarias ?? 0), 0)), ...(["despesas", "resultadoPrevisto", "resultadoApurado"] as const).map((x) => fmtBRL(loads.reduce((s, c) => s + c[x], 0))), ""] }) },
    pendencias: { label: "Pendências financeiras", build: () => ({ title: "Pendências financeiras", headers: ["Pendência", "Referência", "Fornecedor", "Cliente", "Dias na situação", "Valor"], rows: pend.map((p) => [p.grupo, p.referencia, p.fornecedor, p.cliente, p.dias === null ? "—" : String(p.dias), p.valor === null ? "—" : fmtBRL(p.valor)]), totals: [`${pend.length} pendências`, "", "", "", "", fmtBRL(pend.reduce((s, p) => s + (p.valor ?? 0), 0))] }) },
  };
  const filterText = [`Período: ${period}`, f.fornecedor && `Fornecedor: ${options.fornecedores.find(([key]) => key === f.fornecedor)?.[1]}`, f.cliente && `Cliente: ${f.cliente}`, f.cidade && `Cidade: ${f.cidade}`, f.carga && `Carga: #${cargaNumero.get(f.carga)}`, f.situacao && `Situação: ${STAGE[f.situacao]}`].filter(Boolean).join(" · ");
  const excel = () => { const r = reports[reportKey]!.build(); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["TRANSMERIDA — " + r.title], [filterText], [], r.headers, ...r.rows, r.totals]), "Relatório"); XLSX.writeFile(wb, `transmerida-${reportKey}.xlsx`); };
  const pdf = async () => { const r = reports[reportKey]!.build(); downloadBlob(await tabularPdf(`TRANSMERIDA — ${r.title}`, r.headers, r.rows, `${filterText} · Emitido em ${d(today())}`, true, r.totals), `transmerida-${reportKey}.pdf`); };

  const sel = "h-8 border rounded-md px-2 bg-background text-xs max-w-44";
  const th = (key: keyof SupplierRow, label: string, right = true) => <th className={right ? "text-right" : ""}><button type="button" className="inline-flex items-center gap-1 font-semibold" onClick={() => setSort((s) => ({ k: key, asc: s.k === key ? !s.asc : key === "nome" }))}>{label}{sort.k === key && (sort.asc ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}</button></th>;
  const money = (v: number) => fmtBRL(v).replace("R$", "").trim();
  const chart = (title: string, node: React.ReactElement, hint?: string) => <div className="bg-card border rounded-md p-3"><h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>{hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}<div className="h-56 mt-2"><ResponsiveContainer width="100%" height="100%">{node}</ResponsiveContainer></div></div>;
  const tip = { formatter: (v: any) => fmtBRL(Number(v)), contentStyle: { fontSize: 12, background: "var(--card)", border: "1px solid var(--border)", color: "var(--card-foreground)" } };
  const axis = { tick: { fontSize: 11, fill: "var(--muted-foreground)" }, stroke: "var(--border)" };
  const bySupplier = supRows.filter((r) => r.saldo > 0).sort((a, b) => b.saldo - a.saldo).slice(0, 8).map((r) => ({ key: r.key, nome: supName(r).slice(0, 22), saldo: r.saldo }));
  const byStage = [{ nome: "Pendente de envio", valor: k.pendente.valor, key: "pendente" }, { nome: "Enviado", valor: k.enviado.valor, key: "enviado" }, { nome: "Recebido", valor: k.recebido.valor, key: "recebido" }, { nome: "Previsto", valor: k.previsto.valor, key: "previsto" }];
  const shown = detail ? detailSets[detail] : undefined;
  const pendCounts = PENDENCIA_GRUPOS.map((g) => ({ g, n: pend.filter((p) => p.grupo === g).length }));
  const pendRows = pendGroup ? pend.filter((p) => p.grupo === pendGroup) : [];

  return <div className="space-y-4">
    <div className="bg-card border rounded-md p-3 space-y-2">
      <div className="flex flex-wrap gap-2 items-end">
        <div className="flex gap-1">{([["Mês atual", () => monthRange(today().slice(0, 7))], ["Mês anterior", () => { const t = new Date(`${today().slice(0, 7)}-01T12:00:00Z`); t.setUTCMonth(t.getUTCMonth() - 1); return monthRange(t.toISOString().slice(0, 7)); }], ["Ano atual", () => ({ from: `${today().slice(0, 4)}-01-01`, to: `${today().slice(0, 4)}-12-31` })], ["Todo o período", () => ({ from: "", to: "" })]] as [string, () => { from: string; to: string }][]).map(([label, fn]) => <Button key={label} size="sm" variant="outline" onClick={() => { const r = fn(); set({ de: r.from, ate: r.to }); }}>{label}</Button>)}</div>
        <div><Label className="text-[11px]">De</Label><Input aria-label="Período de" type="date" className="h-8 w-36" value={f.de} onChange={(e) => set({ de: e.target.value })} /></div>
        <div><Label className="text-[11px]">Até</Label><Input aria-label="Período até" type="date" className="h-8 w-36" value={f.ate} onChange={(e) => set({ ate: e.target.value })} /></div>
        <div><Label className="text-[11px]">Mês</Label><Input aria-label="Mês" type="month" className="h-8 w-36" value={f.de && f.ate && f.de.slice(0, 7) === f.ate.slice(0, 7) && f.de.endsWith("-01") ? f.de.slice(0, 7) : ""} onChange={(e) => { if (e.target.value) { const r = monthRange(e.target.value); set({ de: r.from, ate: r.to }); } }} /></div>
        <div><Label className="text-[11px]">Ano</Label><Input aria-label="Ano" type="number" min="2020" max="2100" className="h-8 w-20" placeholder="AAAA" onChange={(e) => { const y = e.target.value; if (y.length === 4) set({ de: `${y}-01-01`, ate: `${y}-12-31` }); }} /></div>
        <div><Label className="text-[11px]">Período por</Label><select aria-label="Data de referência do período" className={sel + " block"} value={ref} onChange={(e) => setRef(e.target.value as Ref)}><option value="entrega">Data de entrega</option><option value="envio">Data de envio para cobrança</option><option value="recebimento">Data de recebimento</option></select></div>
      </div>
      <div className="flex flex-wrap gap-2 items-end">
        <div><Label className="text-[11px]">Fornecedor</Label><select aria-label="Fornecedor" className={sel + " block"} value={f.fornecedor} onChange={(e) => set({ fornecedor: e.target.value })}><option value="">Todos</option>{options.fornecedores.map(([key, v]) => <option key={key} value={key}>{v}</option>)}</select></div>
        <div><Label className="text-[11px]">Cliente</Label><select aria-label="Cliente" className={sel + " block"} value={f.cliente} onChange={(e) => set({ cliente: e.target.value })}><option value="">Todos</option>{options.clientes.map((v) => <option key={v} value={v}>{v}</option>)}</select></div>
        <div><Label className="text-[11px]">Cidade</Label><select aria-label="Cidade" className={sel + " block"} value={f.cidade} onChange={(e) => set({ cidade: e.target.value })}><option value="">Todas</option>{options.cidades.map((v) => <option key={v} value={v}>{v}</option>)}</select></div>
        <div><Label className="text-[11px]">Carga</Label><select aria-label="Carga" className={sel + " block"} value={f.carga} onChange={(e) => set({ carga: e.target.value })}><option value="">Todas</option>{cargas.map((c) => <option key={c.id} value={c.id}>#{c.numero}</option>)}</select></div>
        <div><Label className="text-[11px]">Situação financeira</Label><select aria-label="Situação financeira" className={sel + " block"} value={f.situacao} onChange={(e) => set({ situacao: e.target.value })}><option value="">Todas</option>{Object.entries(STAGE).map(([key, v]) => <option key={key} value={key}>{v}</option>)}</select></div>
        <Button size="sm" variant="ghost" onClick={() => setF(NO_FILTERS)}>Limpar filtros</Button>
        <div className="ml-auto flex items-end gap-1">
          <div><Label className="text-[11px]">Relatório</Label><select aria-label="Relatório para exportar" className={sel + " block max-w-56"} value={reportKey} onChange={(e) => setReportKey(e.target.value)}>{Object.entries(reports).map(([key, r]) => <option key={key} value={key}>{r.label}</option>)}</select></div>
          <Button size="sm" variant="outline" onClick={excel}><FileDown />Excel</Button><Button size="sm" variant="outline" onClick={pdf}><FileDown />PDF</Button>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">Saldos mostram a posição atual, independentemente do período. Recebimentos, gráficos mensais e despesas seguem o período ({period}).</p>
    </div>
    {error && <p className="text-sm text-destructive-ink">Não foi possível carregar recibos de descarga e cargas.</p>}

    <div className="grid gap-2 grid-cols-2 lg:grid-cols-4">
      {kpis.map(([key, label, v, unit, hint]) => { const clickable = key in detailSets; return <button key={key} type="button" disabled={!clickable} onClick={() => setDetail(detail === key ? "" : key)} className={`text-left bg-card border rounded-md p-3 ${clickable ? "hover:border-primary" : "cursor-default"} ${detail === key ? "border-primary ring-1 ring-primary" : ""} ${key === "aReceber" ? "border-l-[3px] border-l-primary" : ""}`}>
        <div className="text-[10px] uppercase tracking-wide text-muted-foreground leading-tight min-h-[1.6rem]">{KPI_MARK[key] && <span className="kpi-mark mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ background: KPI_MARK[key] }} aria-hidden="true" />}{label}</div>
        <div className="text-lg font-bold tabular-nums">{fmtBRL(v.valor)}</div>
        <div className="text-[11px] text-muted-foreground">{fmtNum(v.qtd)} {unit} · {hint}</div>
        {!!v.semCalculo && <div className="text-[11px] text-warning-tint-foreground">{v.semCalculo} com cálculo pendente (não somadas)</div>}
      </button>; })}
    </div>

    {shown && <RecordList title={shown.label} headers={noteHeaders} lines={shown.lines} noteRow={noteRow} totals={noteTotals(shown.lines)} onClose={() => setDetail("")} />}

    <section>
      <div className="flex items-end justify-between mb-1"><h2 className="text-sm font-bold">Resumo financeiro por fornecedor</h2><Button size="sm" variant="ghost" onClick={() => setDetail(detail === "periodo" ? "" : "periodo")}>Notas do período por data de {ref}</Button></div>
      <div className="bg-card border rounded-md overflow-auto"><table className="table-erp min-w-max">
        <thead><tr>{th("nome", "Fornecedor", false)}{th("pendNotas", "Notas pendentes")}{th("pendValor", "Pendente de envio")}{th("enviado", "Enviado para cobrança")}{th("recebido", "Recebido no período")}{th("saldo", "Saldo a receber")}{th("previsto", "Previsto (não entregue)")}</tr></thead>
        <tbody>{supRows.map((r) => <tr key={r.key} className="cursor-pointer" onClick={() => onSupplier(r.key)} title="Abrir os registros deste fornecedor no Financeiro"><td className="text-primary font-medium">{supName(r)}</td><td className="text-right">{fmtNum(r.pendNotas)}</td><td className="text-right">{money(r.pendValor)}</td><td className="text-right">{money(r.enviado)}</td><td className="text-right">{money(r.recebido)}</td><td className="text-right font-semibold">{money(r.saldo)}</td><td className="text-right text-muted-foreground">{money(r.previsto)}</td></tr>)}
          {!supRows.length && <tr><td colSpan={7} className="text-center text-muted-foreground py-6">Nenhum registro neste filtro.</td></tr>}</tbody>
        <tfoot><tr className="font-bold border-t-2"><td>Total geral</td><td className="text-right">{fmtNum(sup.total.pendNotas)}</td><td className="text-right">{money(sup.total.pendValor)}</td><td className="text-right">{money(sup.total.enviado)}</td><td className="text-right">{money(sup.total.recebido)}</td><td className="text-right">{money(sup.total.saldo)}</td><td className="text-right">{money(sup.total.previsto)}</td></tr></tfoot>
      </table></div>
    </section>

    <div className="grid gap-3 lg:grid-cols-2">
      {chart("Fretes gerados por entregas × valores recebidos", <BarChart data={series.map((p) => ({ ...p, mes: mesLabel(p.mes) }))}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} /><XAxis dataKey="mes" {...axis} /><YAxis {...axis} width={70} tickFormatter={(v) => fmtNum(Number(v))} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} /><Bar dataKey="gerado" name="Gerado por entregas" fill="var(--primary)" /><Bar dataKey="recebido" name="Recebido" fill="var(--success)" /></BarChart>, "Gerado pela data de entrega; recebido pela data do pagamento.")}
      {chart("Despesas operacionais registradas nas cargas", <BarChart data={series.map((p) => ({ ...p, mes: mesLabel(p.mes) }))}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} /><XAxis dataKey="mes" {...axis} /><YAxis {...axis} width={70} tickFormatter={(v) => fmtNum(Number(v))} /><Tooltip {...tip} /><Bar dataKey="despesas" name="Descarga + combustível + diárias" fill="var(--chart-expense)" /></BarChart>, "Somente o que está lançado nos mapas das cargas.")}
      {chart("Valores a receber por fornecedor", <BarChart data={bySupplier} layout="vertical" margin={{ left: 10 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} /><XAxis type="number" {...axis} tickFormatter={(v) => fmtNum(Number(v))} /><YAxis type="category" dataKey="nome" {...axis} width={130} /><Tooltip {...tip} /><Bar dataKey="saldo" name="Saldo a receber" fill="var(--primary)" className="cursor-pointer" onClick={(p: any) => p?.key && onSupplier(p.key)} /></BarChart>, "Clique em uma barra para abrir o fornecedor.")}
      {chart("Valores por situação de cobrança", <BarChart data={byStage}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} /><XAxis dataKey="nome" {...axis} /><YAxis {...axis} width={70} tickFormatter={(v) => fmtNum(Number(v))} /><Tooltip {...tip} /><Bar dataKey="valor" name="Valor" fill="var(--muted-foreground)" className="cursor-pointer" onClick={(p: any) => p?.key && setDetail(p.key)}>{byStage.map((b) => <Cell key={b.key} fill={STAGE_FILL[b.key]} />)}</Bar></BarChart>, "Clique em uma barra para ver as notas.")}
    </div>

    <section>
      <h2 className="text-sm font-bold mb-1">Pendências financeiras</h2>
      <div className="flex flex-wrap gap-2">{pendCounts.map(({ g, n }) => <button key={g} type="button" onClick={() => setPendGroup(pendGroup === g ? "" : g)} className={`rounded-md border bg-card px-3 py-2 text-left text-xs ${pendGroup === g ? "border-primary ring-1 ring-primary" : "hover:border-primary"}`}><div className="text-base font-bold tabular-nums">{fmtNum(n)}</div>{g}</button>)}</div>
      <p className="text-[11px] text-muted-foreground mt-1">Não há prazo de pagamento cadastrado, por isso nenhuma cobrança é classificada como vencida — apenas os dias em cada situação.</p>
      {pendGroup && <div className="bg-card border rounded-md overflow-auto mt-2 max-h-96"><table className="table-erp min-w-max"><thead><tr><th>Referência</th><th>Fornecedor</th><th>Cliente</th><th className="text-right">Dias na situação</th><th className="text-right">Valor</th></tr></thead>
        <tbody>{pendRows.map((p, i) => <tr key={i}><td>{p.nota_id ? <NotaLink id={p.nota_id} numero={p.referencia} /> : p.referencia}</td><td>{p.supplierKey ? <button type="button" className="text-primary hover:underline" onClick={() => onSupplier(p.supplierKey as string)}>{supplierName(p.fornecedor, null, p.supplierKey.startsWith("nome:") ? undefined : p.supplierKey)}</button> : p.fornecedor}</td><td>{p.cliente}</td><td className="text-right">{p.dias ?? "—"}</td><td className="text-right">{p.valor === null ? "—" : money(p.valor)}</td></tr>)}</tbody>
        <tfoot><tr className="font-bold border-t-2"><td>{pendRows.length} registros</td><td /><td /><td /><td className="text-right">{money(pendRows.reduce((s, p) => s + (p.valor ?? 0), 0))}</td></tr></tfoot></table></div>}
    </section>

    <section>
      <h2 className="text-sm font-bold">Resultado operacional por carga</h2>
      <p className="text-[11px] text-muted-foreground mb-1">Frete das notas menos as despesas lançadas no mapa da carga. Não é o lucro líquido da empresa: custos administrativos, tributários e outros não estão registrados. "Parcial" indica despesa ou cálculo ainda não preenchido.</p>
      <div className="bg-card border rounded-md overflow-auto max-h-[28rem]"><table className="table-erp min-w-max">
        <thead><tr><th>Carga</th><th>Motorista</th><th>Veículo</th><th className="text-right">Frete previsto</th><th className="text-right">Frete entregue</th><th className="text-right">Recebido</th><th className="text-right">Descarga</th><th className="text-right">Combustível</th><th className="text-right">Diárias</th><th className="text-right">Outras</th><th className="text-right">Total despesas</th><th className="text-right">Resultado previsto</th><th className="text-right">Resultado apurado</th><th>Situação</th></tr></thead>
        <tbody>{loads.map((c) => { const v = (x: number | null) => (x === null ? <span className="text-muted-foreground">não lançado</span> : money(x)); return <tr key={c.id}><td><button type="button" className="text-primary hover:underline font-medium" onClick={() => set({ carga: c.id })}>#{c.numero}</button></td><td>{c.motorista}</td><td>{c.veiculo}</td><td className="text-right">{money(c.previsto)}</td><td className="text-right">{money(c.concluido)}</td><td className="text-right">{money(c.recebido)}</td><td className="text-right">{v(c.descarga)}</td><td className="text-right">{v(c.combustivel)}</td><td className="text-right">{v(c.diarias)}</td><td className="text-right text-muted-foreground">sem registro</td><td className="text-right">{money(c.despesas)}</td><td className="text-right">{money(c.resultadoPrevisto)}</td><td className="text-right font-semibold">{money(c.resultadoApurado)}</td><td>{c.parcial ? <span className="rounded bg-warning/20 text-warning-tint-foreground px-1.5 py-0.5 text-[11px]">Parcial</span> : "Completo"}</td></tr>; })}
          {!loads.length && <tr><td colSpan={14} className="text-center text-muted-foreground py-6">Nenhuma carga neste filtro.</td></tr>}</tbody>
        <tfoot><tr className="font-bold border-t-2"><td>{loads.length} cargas</td><td /><td />{(["previsto", "concluido", "recebido"] as const).map((x) => <td key={x} className="text-right">{money(loads.reduce((s, c) => s + c[x], 0))}</td>)}{(["descarga", "combustivel", "diarias"] as const).map((x) => <td key={x} className="text-right">{money(loads.reduce((s, c) => s + (c[x] ?? 0), 0))}</td>)}<td />{(["despesas", "resultadoPrevisto", "resultadoApurado"] as const).map((x) => <td key={x} className="text-right">{money(loads.reduce((s, c) => s + c[x], 0))}</td>)}<td /></tr></tfoot>
      </table></div>
    </section>
  </div>;
}

function RecordList({ title, headers, lines, noteRow, totals, onClose }: { title: string; headers: string[]; lines: DashLine[]; noteRow: (l: DashLine) => string[]; totals: string[]; onClose: () => void }) {
  return <section className="bg-card border border-primary/40 rounded-md">
    <div className="flex items-center justify-between px-3 py-2 border-b"><h2 className="text-sm font-bold">{title}</h2><Button size="sm" variant="ghost" onClick={onClose}>Fechar</Button></div>
    <div className="overflow-auto max-h-96"><table className="table-erp min-w-max"><thead><tr>{headers.map((h, i) => <th key={h} className={i >= 9 ? "text-right" : ""}>{h}</th>)}</tr></thead>
      <tbody>{lines.slice(0, 500).map((l) => { const row = noteRow(l); return <tr key={l.note.id}>{row.map((c, j) => <td key={j} className={j >= 9 ? "text-right" : ""}>{j === 1 ? <NotaLink id={l.note.nota_id} numero={c} /> : c}</td>)}</tr>; })}
        {!lines.length && <tr><td colSpan={headers.length} className="text-center text-muted-foreground py-6">Nenhum registro.</td></tr>}</tbody>
      <tfoot><tr className="font-bold border-t-2">{totals.map((c, j) => <td key={j} className={j >= 9 ? "text-right" : ""}>{c}</td>)}</tr></tfoot></table></div>
    {lines.length > 500 && <p className="px-3 py-1 text-[11px] text-muted-foreground">Mostrando 500 de {lines.length}; exporte o relatório para ver todos.</p>}
  </section>;
}
