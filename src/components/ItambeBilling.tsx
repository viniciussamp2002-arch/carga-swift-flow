import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { suggestBillingDocument } from "@/lib/billing-doc";
import type { UnloadReceipt } from "@/lib/note-services";
import { FilterTh } from "./ColumnFilter";
import { NotaLinks } from "./Consulta";
import { EditableFreight } from "./ManualFreight";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { Input } from "./ui/input";
import { useClientAliases } from "@/hooks/useClientAliases";
import { applyColumnFilters, cascadeOptions, hasActiveFilters, sortRows, type ColFilters, type ColSort, type Getters } from "@/lib/column-filters";
import { ITAMBE_UNLOAD_HEADERS, itambeFaturaError, itambeLines, itambeReceipts, itambeUnloadMessage, itambeUnloadTotal, type ItambeUnloadLine } from "@/lib/itambe-billing";
import { joinDistinct } from "@/lib/supplier-billing";
import { fmtBRL, fmtDate, fmtNum } from "@/lib/format";
import type { FinRow } from "@/lib/billing";
import { inPeriod } from "@/lib/billing";

type Row = FinRow & { raw: any };

export function ItambePending({ rows, docs, sel, setSel, busy, onSend, onMemory }: {
  rows: Row[]; docs: Map<string, any>; sel: string[];
  setSel: (ids: string[]) => void; busy: boolean; onSend: () => void; onMemory: (value: any) => void;
}) {
  const alias = useClientAliases();
  const [query, setQuery] = useState("");
  const [dates, setDates] = useState({ de: "", ate: "" });
  const [filters, setFilters] = useState<ColFilters>({});
  const [sort, setSort] = useState<ColSort>(null);
  const groups = itambeLines(rows, (r) => r.raw.notas_fiscais);
  type Line = (typeof groups)[number];
  const note = (r: Row) => r.raw.notas_fiscais;
  const getters: Getters<Line> = {
    notas: (l) => joinDistinct(l.rows.map((r) => String(note(r).numero))),
    transporte: (l) => joinDistinct(l.rows.map((r) => note(r).carga_entrada?.numero_transporte)),
    cliente: (l) => joinDistinct(l.rows.map((r) => alias(note(r).cliente, note(r).cnpj_destinatario))),
    cidade: (l) => joinDistinct(l.rows.map((r) => `${note(r).cidade ?? ""}/${note(r).uf ?? ""}`)),
    entrega: (l) => joinDistinct(l.rows.map((r) => r.data_entrega ? fmtDate(r.data_entrega.slice(0, 10) + "T12:00") : "—")),
    doc: (l) => joinDistinct(l.rows.map((r) => { const doc = docs.get(note(r).id); return doc ? `${doc.tipo === "cte" ? "CT-e" : "NFS-e"} ${doc.numero}` : ""; })),
    peso: (l) => fmtNum(l.rows.reduce((t, r) => t + Number(note(r).peso ?? 0), 0), 2),
    frete: (l) => l.rows.every((r) => r.calculado) ? fmtBRL(l.rows.reduce((t, r) => t + r.valor_frete, 0)) : "Cálculo pendente",
  };
  const numeric = {
    peso: (l: Line) => l.rows.reduce((t, r) => t + Number(note(r).peso ?? 0), 0),
    frete: (l: Line) => l.rows.every((r) => r.calculado) ? l.rows.reduce((t, r) => t + r.valor_frete, 0) : Number.NaN,
  };
  const base = groups.filter((l) => (!dates.de && !dates.ate || l.rows.some((r) => inPeriod(r.data_entrega, dates.de, dates.ate))) && (!query.trim() || Object.values(getters).some((get) => get(l).toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR")))));
  const list = sortRows(applyColumnFilters(base, filters, getters), sort, getters, numeric);
  const th = (key: string, label: string, className = "") => <FilterTh label={label} colKey={key} filters={filters} setFilters={setFilters} sort={sort} setSort={setSort} options={() => cascadeOptions(base, filters, getters, key)} className={className} />;
  const selected = rows.filter((r) => sel.includes(r.id));
  const pending = selected.some((r) => !r.calculado);
  const toggle = (ids: string[], checked: boolean) => setSel(checked ? [...new Set([...sel, ...ids])] : sel.filter((id) => !ids.includes(id)));
  const visibleIds = list.flatMap((l) => l.rows.map((r) => r.id));
  return <>
    <div className="flex flex-wrap gap-2 items-center mb-2">
      <label className="text-xs">Entrega de<Input aria-label="Entrega de" type="date" className="h-9" value={dates.de} onChange={(e) => setDates({ ...dates, de: e.target.value })} /></label>
      <label className="text-xs">Entrega até<Input aria-label="Entrega até" type="date" className="h-9" value={dates.ate} onChange={(e) => setDates({ ...dates, ate: e.target.value })} /></label>
      <Input aria-label="Buscar nas notas do Itambé" placeholder="Buscar notas, cliente, cidade, transporte ou documento" className="h-9 w-80 max-w-full" value={query} onChange={(e) => setQuery(e.target.value)} />
      {(query || dates.de || dates.ate || hasActiveFilters(filters) || sort) && <Button variant="ghost" size="sm" onClick={() => { setQuery(""); setDates({ de: "", ate: "" }); setFilters({}); setSort(null); }}>Limpar filtros</Button>}
      <span className="text-xs text-muted-foreground">{list.length} linha(s) · {visibleIds.length} nota(s)</span>
      <span className="ml-auto text-sm">{selected.length} nota(s) selecionada(s) · <b>{fmtBRL(selected.reduce((t, r) => t + (r.calculado ? r.valor_frete : 0), 0))}</b>{pending && " · há cálculo pendente"}</span>
      <Button disabled={!selected.length || pending || busy} onClick={onSend}>Marcar como enviada</Button>
    </div>
    <div className="bg-card border rounded-md overflow-auto"><table className="table-erp min-w-max" aria-label="Notas agrupadas do Itambé">
      <thead><tr><th><Checkbox aria-label="Selecionar todas" checked={visibleIds.length > 0 && visibleIds.every((id) => sel.includes(id))} onCheckedChange={(v) => toggle(visibleIds, v === true)} /></th>{th("notas", "Notas")}{th("transporte", "Número de transporte")}{th("cliente", "Cliente")}{th("cidade", "Cidade / UF")}{th("entrega", "Entrega")}{th("peso", "Peso", "text-right")}{th("doc", "CT-e / NFS-e")}{th("frete", "Frete", "text-right")}</tr></thead>
      <tbody>{list.map((l) => {
        const notes = l.rows.map((r) => ({ id: note(r).id as string, numero: String(note(r).numero) }));
        const ids = l.rows.map((r) => r.id);
        const all = ids.every((id) => sel.includes(id));
        return <tr key={l.key}>
          <td><Checkbox aria-label={`Selecionar notas ${getters["notas"]!(l)}`} checked={all ? true : ids.some((id) => sel.includes(id)) ? "indeterminate" : false} onCheckedChange={(v) => toggle(ids, v === true)} /></td>
          <td><NotaLinks notas={notes} /></td><td>{getters["transporte"]!(l) || "—"}</td><td>{getters["cliente"]!(l)}</td><td>{getters["cidade"]!(l)}</td><td>{getters["entrega"]!(l)}</td>
          <td className="text-right">{fmtNum(l.rows.reduce((t, r) => t + Number(note(r).peso ?? 0), 0), 2)}</td>
          <td><LineDocCell notas={l.rows.map((r) => note(r))} docs={docs} /></td>
          <td className="text-right">{l.rows.every((r) => r.calculado) ? l.rows.some((r) => r.raw.valor_manual != null) ? <EditableFreight items={l.rows.map((r) => ({ id: note(r).id, numero: note(r).numero, finance: r.raw }))}>{fmtBRL(l.rows.reduce((t, r) => t + r.valor_frete, 0))}</EditableFreight> : <button type="button" className="underline decoration-dotted" onClick={() => onMemory(l.rows[0]?.raw.calculos_frete?.memoria)}>{fmtBRL(l.rows.reduce((t, r) => t + r.valor_frete, 0))}</button> : <span className="text-warning-tint-foreground font-semibold">Cálculo pendente</span>}</td>
        </tr>;
      })}{!list.length && <tr><td colSpan={9} className="text-center text-muted-foreground py-6">Nenhuma nota pendente de envio.</td></tr>}</tbody>
    </table></div>
  </>;
}

/** One CT-e / NFS-e field for the whole grouped line: the number typed is kept on every note of the line. */
function LineDocCell({ notas, docs }: { notas: any[]; docs: Map<string, any> }) {
  const qc = useQueryClient();
  const current = notas.map((n) => docs.get(n.id)).filter(Boolean);
  const stored = joinDistinct(current.map((x) => String(x.numero)));
  const [v, setV] = useState(stored);
  const [seen, setSeen] = useState(stored);
  if (seen !== stored) { setSeen(stored); setV(stored); }
  const tipo: "cte" | "nfse" = current[0]?.tipo ?? suggestBillingDocument(notas[0]?.cidade, notas[0]?.uf);
  const label = notas.map((n) => n.numero).join(" / ");
  async function save() {
    const numero = v.trim();
    if (numero === stored) return;
    if (!numero) { toast.error("Informe o número"); setV(stored); return; }
    const r = await supabase.from("documentos_cobranca_nota").upsert(notas.map((n) => ({ nota_id: n.id as string, tipo, numero })));
    if (r.error) { toast.error(r.error.message); setV(stored); return; }
    toast.success(`${tipo === "cte" ? "CT-e" : "Nota fiscal de serviço"} registrado`);
    qc.invalidateQueries({ queryKey: ["finance-billing"] });
    for (const n of notas) qc.invalidateQueries({ queryKey: ["consulta-nota-extra", n.id] });
  }
  return <div className="flex items-center gap-1"><span className="text-[10px] text-muted-foreground">{tipo === "cte" ? "CT-e" : "NFS-e"}</span><Input aria-label={`CT-e / NFS-e NF ${label}`} className="h-7 w-28" value={v} onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} /></div>;
}

const UNLOAD_VIEWS = [["nao_cobrado", "A faturar"], ["cobrado", "Faturadas e enviadas"], ["recebido", "Recebidas"]] as const;
const todayBR = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Fortaleza" });
const day = (v: string | null | undefined) => (v ? fmtDate(v.slice(0, 10) + "T12:00") : "—");

/** Itambé unloading is charged apart from freight: receipts are joined, sent by e-mail and marked as billed. */
export function ItambeUnloading({ rows, recibos }: { rows: Row[]; recibos: UnloadReceipt[] }) {
  const qc = useQueryClient();
  const alias = useClientAliases();
  const [view, setView] = useState<(typeof UNLOAD_VIEWS)[number][0]>("nao_cobrado");
  const [sel, setSel] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(todayBR());
  const [fatura, setFatura] = useState("");
  const [busy, setBusy] = useState(false);
  const [filters, setFilters] = useState<ColFilters>({});
  const [sort, setSort] = useState<ColSort>(null);
  const notes = new Map(rows.map((r) => [r.raw.notas_fiscais?.id as string, r.raw.notas_fiscais]));
  const all = itambeReceipts([...notes.keys()], recibos).sort((a, b) => a.numero - b.numero);
  const statusLabel = (situacao: string) => situacao === "cobrado" ? "Faturada e enviada" : situacao === "recebido" ? "Recebida" : "A faturar";
  const lineOf = (r: UnloadReceipt): ItambeUnloadLine => {
    const ns = r.notas.map((id) => notes.get(id)).filter(Boolean);
    return { recibo: r.numero, data: day(r.data), notas: joinDistinct(ns.map((n) => String(n.numero)), ", "), transporte: joinDistinct(ns.map((n) => n.carga_entrada?.numero_transporte)), cliente: joinDistinct(ns.map((n) => alias(n.cliente, n.cnpj_destinatario))), cidade: joinDistinct(ns.map((n) => `${n.cidade ?? ""}/${n.uf ?? ""}`)), valor: r.valor };
  };
  const base = all.filter((r) => (r.situacao ?? "nao_cobrado") === view);
  const getters: Getters<UnloadReceipt> = {
    recibo: (r) => String(r.numero),
    data: (r) => day(r.data),
    notas: (r) => lineOf(r).notas,
    transporte: (r) => lineOf(r).transporte,
    cliente: (r) => lineOf(r).cliente,
    cidade: (r) => lineOf(r).cidade,
    valor: (r) => fmtBRL(r.valor),
    faturada: (r) => day(r.cobradoEm),
    fatura: (r) => r.fatura ?? "",
    situacao: (r) => statusLabel(r.situacao ?? "nao_cobrado"),
  };
  const numeric = {
    recibo: (r: UnloadReceipt) => r.numero,
    data: (r: UnloadReceipt) => Date.parse(r.data ?? ""),
    valor: (r: UnloadReceipt) => r.valor,
    faturada: (r: UnloadReceipt) => Date.parse(r.cobradoEm ?? ""),
  };
  const list = sortRows(applyColumnFilters(base, filters, getters), sort, getters, numeric);
  const th = (key: string, label: string, className = "") => <FilterTh key={key} label={label} colKey={key} filters={filters} setFilters={setFilters} sort={sort} setSort={setSort} options={() => cascadeOptions(base, filters, getters, key)} className={className} />;
  const chosen = all.filter((r) => sel.includes(r.id) && (r.situacao ?? "nao_cobrado") === "nao_cobrado");
  const lines = chosen.map(lineOf);
  const message = itambeUnloadMessage(lines);
  const refresh = () => { for (const key of ["finance-billing", "recibos-descarga-cliente", "finance-dashboard-extras"]) qc.invalidateQueries({ queryKey: [key] }); };
  async function mark(ids: string[], situacao: string, ok: string, data?: string, fatura?: string) {
    setBusy(true);
    let failed = "";
    for (const id of ids) { const r = await supabase.rpc("atualizar_recibo_descarga_cliente", { _id: id, _situacao: situacao, ...(data ? { _data: data } : {}), ...(fatura ? { _fatura: fatura } : {}) }); if (r.error) { failed = r.error.message; break; } }
    setBusy(false); refresh();
    if (failed) { toast.error(failed); return false; }
    toast.success(ok); return true;
  }
  async function copy() {
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([message.html], { type: "text/html" }), "text/plain": new Blob([message.text], { type: "text/plain" }) })]);
      else await navigator.clipboard.writeText(message.text);
      toast.success("Mensagem copiada. Cole no e-mail e anexe os recibos.");
    } catch { toast.error("Não foi possível copiar. Permita o acesso à área de transferência."); }
  }
  return <>
    <p className="text-xs text-muted-foreground mb-2">A descarga do Itambé não entra na cobrança do frete. Marque os recibos, gere a mensagem do e-mail e depois marque como faturada e enviada.</p>
    <div className="flex flex-wrap gap-2 items-center mb-2">
      {UNLOAD_VIEWS.map(([k, label]) => <Button key={k} size="sm" variant={view === k ? "secondary" : "ghost"} onClick={() => setView(k)}>{label} ({all.filter((r) => (r.situacao ?? "nao_cobrado") === k).length})</Button>)}
      {(hasActiveFilters(filters) || sort) && <Button size="sm" variant="ghost" onClick={() => { setFilters({}); setSort(null); }}>Limpar filtros</Button>}
      <span className="text-xs text-muted-foreground">{list.length} de {base.length} recibo(s)</span>
      {view === "nao_cobrado" && <><span className="ml-auto text-sm">{chosen.length} recibo(s) selecionado(s) · <b>{fmtBRL(itambeUnloadTotal(chosen))}</b></span>
        <Button disabled={!chosen.length || busy} onClick={() => { setDate(todayBR()); setFatura(""); setOpen(true); }}>Gerar mensagem e faturar</Button></>}
    </div>
    <div className="bg-card border rounded-md overflow-auto"><table className="table-erp min-w-max" aria-label="Recibos de descarga do Itambé">
      <thead><tr>{view === "nao_cobrado" && <th><Checkbox aria-label="Selecionar todos os recibos" checked={list.length > 0 && list.every((r) => sel.includes(r.id))} onCheckedChange={(v) => setSel(v === true ? list.map((r) => r.id) : [])} /></th>}{th("recibo", "Recibo")}{th("situacao", "Situação")}{th("data", "Data da descarga")}{th("notas", "Notas fiscais")}{th("transporte", "Número de transporte")}{th("cliente", "Cliente")}{th("cidade", "Cidade / UF")}{th("valor", "Valor", "text-right")}{view !== "nao_cobrado" && th("faturada", "Faturada e enviada em")}{view !== "nao_cobrado" && th("fatura", "Fatura")}{view === "cobrado" && <th>Ações</th>}</tr></thead>
      <tbody>{list.map((r) => { const l = lineOf(r); return <tr key={r.id}>
        {view === "nao_cobrado" && <td><Checkbox aria-label={`Selecionar recibo ${r.numero}`} checked={sel.includes(r.id)} onCheckedChange={(v) => setSel(v === true ? [...sel, r.id] : sel.filter((id) => id !== r.id))} /></td>}
        <td>nº {r.numero}</td><td>{statusLabel(r.situacao ?? "nao_cobrado")}</td><td>{l.data}</td><td><NotaLinks notas={r.notas.filter((id) => notes.has(id)).map((id) => ({ id, numero: String(notes.get(id).numero) }))} /></td><td>{l.transporte || "—"}</td><td>{l.cliente}</td><td>{l.cidade}</td><td className="text-right">{fmtBRL(r.valor)}</td>
        {view !== "nao_cobrado" && <td>{day(r.cobradoEm)}</td>}{view !== "nao_cobrado" && <td>{r.fatura || "—"}</td>}
        {view === "cobrado" && <td><span className="flex gap-1"><Button size="sm" variant="outline" disabled={busy} onClick={() => mark([r.id], "recebido", `Recibo nº ${r.numero} marcado como recebido`)}>Marcar como recebida</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => mark([r.id], "nao_cobrado", `Recibo nº ${r.numero} voltou para a faturar`)}>Desfazer</Button></span></td>}
      </tr>; })}{!list.length && <tr><td colSpan={view === "nao_cobrado" ? 9 : view === "cobrado" ? 11 : 10} className="text-center text-muted-foreground py-6">{base.length ? "Nenhum recibo corresponde aos filtros." : "Nenhum recibo de descarga nesta situação."}</td></tr>}
      {list.length > 0 && <tr className="font-semibold"><td colSpan={view === "nao_cobrado" ? 8 : 7} className="text-right">Total</td><td className="text-right">{fmtBRL(itambeUnloadTotal(list))}</td>{view !== "nao_cobrado" && <td colSpan={view === "cobrado" ? 3 : 2} />}</tr>}</tbody>
    </table></div>
    <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}><DialogContent className="max-w-3xl max-h-[90vh] overflow-auto"><DialogHeader><DialogTitle>Cobrança de descarga · {lines.length} recibo(s) · {fmtBRL(itambeUnloadTotal(lines))}</DialogTitle></DialogHeader>
      <div className="text-sm space-y-2">
        <div><span className="text-xs text-muted-foreground">Assunto</span><div className="font-medium">{message.subject}</div></div>
        <div className="overflow-auto border rounded-md"><table className="table-erp min-w-max" aria-label="Tabela da mensagem"><thead><tr>{ITAMBE_UNLOAD_HEADERS.map((h, i) => <th key={h} className={i === 6 ? "text-right" : ""}>{h}</th>)}</tr></thead>
          <tbody>{lines.map((l) => <tr key={l.recibo}><td>{l.recibo}</td><td>{l.data}</td><td>{l.notas}</td><td>{l.transporte || "—"}</td><td>{l.cliente}</td><td>{l.cidade}</td><td className="text-right">{fmtBRL(l.valor)}</td></tr>)}<tr className="font-semibold"><td colSpan={6} className="text-right">Total</td><td className="text-right">{fmtBRL(itambeUnloadTotal(lines))}</td></tr></tbody></table></div>
        <pre aria-label="Texto da mensagem" className="whitespace-pre-wrap text-xs bg-muted rounded-md p-2 max-h-56 overflow-auto font-sans">{message.text}</pre>
        <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={copy}>Copiar mensagem com a tabela</Button><Button variant="outline" asChild><a href={`mailto:?subject=${encodeURIComponent(message.subject)}&body=${encodeURIComponent(message.text)}`}>Abrir no e-mail</a></Button></div>
        <label className="text-xs block w-44">Faturada e enviada em<Input aria-label="Faturada e enviada em" type="date" max={todayBR()} className="h-9" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="text-xs block w-64">Número da fatura<Input aria-label="Número da fatura" className="h-9" value={fatura} onChange={(e) => setFatura(e.target.value)} placeholder="Ex.: NF-e 1234" /></label>
      </div>
      <DialogFooter><Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Fechar</Button><Button disabled={busy || !lines.length || !date || !!itambeFaturaError(fatura)} onClick={async () => { if (await mark(chosen.map((r) => r.id), "cobrado", `${chosen.length} recibo(s) marcados como faturados e enviados`, date, fatura.trim())) { setOpen(false); setSel([]); setFatura(""); } }}>Marcar como faturada e enviada</Button></DialogFooter>
    </DialogContent></Dialog>
  </>;
}
