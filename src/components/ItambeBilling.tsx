import { useState } from "react";
import { FilterTh } from "./ColumnFilter";
import { NotaLinks } from "./Consulta";
import { ServiceCells, type Services } from "./NoteServices";
import { EditableFreight } from "./ManualFreight";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { Input } from "./ui/input";
import { useClientAliases } from "@/hooks/useClientAliases";
import { applyColumnFilters, cascadeOptions, hasActiveFilters, sortRows, type ColFilters, type ColSort, type Getters } from "@/lib/column-filters";
import { itambeLines } from "@/lib/itambe-billing";
import { joinDistinct } from "@/lib/supplier-billing";
import { fmtBRL, fmtDate, fmtNum } from "@/lib/format";
import { openConsulta } from "@/lib/consulta-store";
import type { FinRow } from "@/lib/billing";
import { inPeriod } from "@/lib/billing";

type Row = FinRow & { raw: any };

export function ItambePending({ rows, docs, services, sel, setSel, busy, onSend, onMemory }: {
  rows: Row[]; docs: Map<string, any>; services: Services; sel: string[];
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
  };
  const base = groups.filter((l) => (!dates.de && !dates.ate || l.rows.some((r) => inPeriod(r.data_entrega, dates.de, dates.ate))) && (!query.trim() || Object.values(getters).some((get) => get(l).toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR")))));
  const list = sortRows(applyColumnFilters(base, filters, getters), sort, getters);
  const th = (key: string, label: string) => <FilterTh label={label} colKey={key} filters={filters} setFilters={setFilters} sort={sort} setSort={setSort} options={() => cascadeOptions(base, filters, getters, key)} />;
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
      <thead><tr><th><Checkbox aria-label="Selecionar todas" checked={visibleIds.length > 0 && visibleIds.every((id) => sel.includes(id))} onCheckedChange={(v) => toggle(visibleIds, v === true)} /></th>{th("notas", "Notas")}{th("transporte", "Número de transporte")}{th("cliente", "Cliente")}{th("cidade", "Cidade / UF")}{th("entrega", "Entrega")}<th className="text-right">Peso</th>{th("doc", "CT-e / NFS-e")}<th className="text-right">Frete</th><th className="text-right">Descarga</th></tr></thead>
      <tbody>{list.map((l) => {
        const notes = l.rows.map((r) => ({ id: note(r).id as string, numero: String(note(r).numero) }));
        const ids = l.rows.map((r) => r.id);
        const all = ids.every((id) => sel.includes(id));
        return <tr key={l.key}>
          <td><Checkbox aria-label={`Selecionar notas ${getters["notas"]!(l)}`} checked={all ? true : ids.some((id) => sel.includes(id)) ? "indeterminate" : false} onCheckedChange={(v) => toggle(ids, v === true)} /></td>
          <td><NotaLinks notas={notes} /></td><td>{getters["transporte"]!(l) || "—"}</td><td>{getters["cliente"]!(l)}</td><td>{getters["cidade"]!(l)}</td><td>{getters["entrega"]!(l)}</td>
          <td className="text-right">{fmtNum(l.rows.reduce((t, r) => t + Number(note(r).peso ?? 0), 0), 2)}</td>
          <td><button type="button" className="underline decoration-dotted" aria-label={`Consultar CT-e / NFS-e das notas ${getters["notas"]!(l)}`} onClick={() => openConsulta({ kind: "nota", id: notes[0]!.id })}>{getters["doc"]!(l) || "Informar CT-e / NFS-e"}</button></td>
          <td className="text-right">{l.rows.every((r) => r.calculado) ? l.rows.some((r) => r.raw.valor_manual != null) ? <EditableFreight items={l.rows.map((r) => ({ id: note(r).id, numero: note(r).numero, finance: r.raw }))}>{fmtBRL(l.rows.reduce((t, r) => t + r.valor_frete, 0))}</EditableFreight> : <button type="button" className="underline decoration-dotted" onClick={() => onMemory(l.rows[0]?.raw.calculos_frete?.memoria)}>{fmtBRL(l.rows.reduce((t, r) => t + r.valor_frete, 0))}</button> : <span className="text-warning-tint-foreground font-semibold">Cálculo pendente</span>}</td>
          <ServiceCells notas={notes} services={services} only="descarga" />
        </tr>;
      })}{!list.length && <tr><td colSpan={10} className="text-center text-muted-foreground py-6">Nenhuma nota pendente de envio.</td></tr>}</tbody>
    </table></div>
  </>;
}