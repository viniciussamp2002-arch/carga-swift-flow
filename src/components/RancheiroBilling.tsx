import { Fragment, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { FilterTh } from "./ColumnFilter";
import { NotaLink } from "./Consulta";
import { EditableFreight } from "./ManualFreight";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { Input } from "./ui/input";
import { useClientAliases } from "@/hooks/useClientAliases";
import { applyColumnFilters, cascadeOptions, hasActiveFilters, sortRows, type ColFilters, type ColSort, type Getters } from "@/lib/column-filters";
import { rancheiroAmount, rancheiroLines, rancheiroReturnPending, rancheiroTotals, type RancheiroReturn } from "@/lib/rancheiro-billing";
import { joinDistinct, lineReady } from "@/lib/supplier-billing";
import { fmtBRL, fmtDate, fmtNum } from "@/lib/format";
import { inPeriod, type FinRow } from "@/lib/billing";

type Row = FinRow & { raw: any };
const day = (v: string | null | undefined) => (v ? fmtDate(v.slice(0, 10) + "T12:00") : "—");
const NOTE_STATUS: Record<string, string> = { disponivel: "No depósito", separacao: "Em separação", carregamento: "Em carregamento", em_rota: "Em rota", nao_entregue: "Não entregue", devolvida: "Devolvida", entregue: "Entregue" };

/** Rancheiro pending charges: one line per romaneio, opened on click to show its notes; the selection still carries the notes' finance ids. */
export function RancheiroPending({ rows, stageOf, sel, setSel, busy, onSend, onMemory }: {
  rows: Row[]; stageOf: (r: Row) => string | null; sel: string[]; setSel: (ids: string[]) => void; busy: boolean; onSend: () => void; onMemory: (value: any) => void;
}) {
  const alias = useClientAliases();
  const [query, setQuery] = useState("");
  const [dates, setDates] = useState({ de: "", ate: "" });
  const [filters, setFilters] = useState<ColFilters>({});
  const [sort, setSort] = useState<ColSort>(null);
  const [open, setOpen] = useState<string[]>([]);
  const note = (r: Row) => r.raw.notas_fiscais;
  const lines = rancheiroLines(rows, (r) => ({ id: r.id, romaneioId: note(r)?.romaneio_id ?? null, status: note(r)?.status ?? null, stage: stageOf(r) }));
  type Line = (typeof lines)[number];
  const noteIds = [...new Set(lines.flatMap((l) => l.pendentes.map((r) => note(r).id as string)))].sort();
  const returns = useQuery({
    queryKey: ["rancheiro-billing-returns", noteIds], enabled: noteIds.length > 0, staleTime: 60_000,
    queryFn: async () => {
      const out: RancheiroReturn[] = [];
      for (let i = 0; i < noteIds.length; i += 100) {
        const r = await supabase.from("devolucoes").select("nota_origem_id,peso_devolvido,documental").in("nota_origem_id", noteIds.slice(i, i + 100));
        if (r.error) throw r.error;
        out.push(...(r.data ?? []));
      }
      return out;
    },
  });
  const pendingReturn = new Set((returns.data ?? []).filter(rancheiroReturnPending).map((d) => d.nota_origem_id));
  const amount = (r: Row) => rancheiroAmount(note(r)?.peso, r.calculado ? r.valor_frete : null, r.raw.calculos_frete?.memoria);
  const totals = (l: Line) => rancheiroTotals(l.pendentes.map(amount));
  const label = (l: Line) => { const n = note(l.notas[0]!); return n?.romaneio?.numero ? String(n.romaneio.numero) : `Sem romaneio · NF ${n?.numero ?? ""}`; };
  const block = (l: Line) => !lineReady(l) ? `Aguardando entrega de ${l.faltam.length} nota(s)` : l.pendentes.some((r) => pendingReturn.has(note(r).id)) ? "Devolução aguardando conferência do peso" : l.pendentes.some((r) => !r.calculado) ? "Cálculo de frete pendente" : null;
  const getters: Getters<Line> = {
    romaneio: label,
    data: (l) => day(note(l.notas[0]!)?.romaneio?.data),
    clientes: (l) => joinDistinct(l.notas.map((r) => alias(note(r).cliente, note(r).cnpj_destinatario))),
    cidades: (l) => joinDistinct(l.notas.map((r) => `${note(r).cidade ?? ""}/${note(r).uf ?? ""}`)),
    entrega: (l) => day(l.pendentes.map((r) => r.data_entrega ?? "").sort().at(-1)),
    situacao: (l) => block(l) ?? "Pronto para enviar",
  };
  const text = query.trim().toLocaleLowerCase("pt-BR");
  const base = lines.filter((l) => (!dates.de && !dates.ate || l.pendentes.some((r) => inPeriod(r.data_entrega, dates.de, dates.ate)))
    && (!text || `${Object.values(getters).map((g) => g(l)).join(" ")} ${l.notas.map((r) => note(r).numero).join(" ")}`.toLocaleLowerCase("pt-BR").includes(text)));
  const list = sortRows(applyColumnFilters(base, filters, getters), sort ?? { key: "romaneio", dir: "desc" } as ColSort, getters, {
    romaneio: (l) => Number(String(note(l.notas[0]!)?.romaneio?.numero ?? "").replace(",", ".")) || 0,
    data: (l) => Date.parse(note(l.notas[0]!)?.romaneio?.data || "1970-01-01"),
    entrega: (l) => Date.parse(l.pendentes.map((r) => r.data_entrega ?? "").sort().at(-1) || "1970-01-01"),
  });
  const th = (key: string, text: string) => <FilterTh label={text} colKey={key} filters={filters} setFilters={setFilters} sort={sort} setSort={setSort} options={() => cascadeOptions(base, filters, getters, key)} />;
  const idsOf = (l: Line) => l.pendentes.map((r) => r.id);
  const selectable = list.filter((l) => !block(l));
  const selectableIds = selectable.flatMap(idsOf);
  const toggle = (ids: string[], checked: boolean) => setSel(checked ? [...new Set([...sel, ...ids])] : sel.filter((id) => !ids.includes(id)));
  const chosen = lines.filter((l) => idsOf(l).every((id) => sel.includes(id)));
  const chosenTotal = chosen.reduce((t, l) => t + (totals(l).frete ?? 0), 0);
  const active = query || dates.de || dates.ate || hasActiveFilters(filters) || sort;
  return <>
    <div className="flex flex-wrap gap-2 items-end mb-2">
      <label className="text-xs">Entrega de<Input aria-label="Entrega de" type="date" className="h-9" value={dates.de} onChange={(e) => setDates({ ...dates, de: e.target.value })} /></label>
      <label className="text-xs">Entrega até<Input aria-label="Entrega até" type="date" className="h-9" value={dates.ate} onChange={(e) => setDates({ ...dates, ate: e.target.value })} /></label>
      <Input aria-label="Buscar romaneio, nota, cliente ou cidade" placeholder="Buscar romaneio, nota, cliente ou cidade" className="h-9 w-72 max-w-full" value={query} onChange={(e) => setQuery(e.target.value)} />
      {active && <Button variant="ghost" size="sm" onClick={() => { setQuery(""); setDates({ de: "", ate: "" }); setFilters({}); setSort(null); }}><X className="mr-1 h-4 w-4" />Limpar filtros</Button>}
      <span className="text-xs text-muted-foreground">{list.length} de {lines.length} romaneio(s)</span>
      <span className="text-sm sm:ml-auto">{chosen.length} romaneio(s) selecionado(s) · <b>{fmtBRL(chosenTotal)}</b></span>
      <Button disabled={!sel.length || busy} onClick={onSend}>Marcar como enviada</Button>
    </div>
    <p className="text-xs text-muted-foreground mb-2">Uma linha por romaneio. Clique na linha para ver as notas. O frete já vem com o desconto das devoluções conferidas.</p>
    {returns.isError && <p className="text-xs text-warning-tint-foreground mb-2">Não foi possível conferir as devoluções pendentes; o envio continua bloqueando nota com devolução sem peso.</p>}
    <div className="bg-card border rounded-md overflow-auto"><table className="table-erp min-w-max" aria-label="Romaneios pendentes de envio">
      <thead><tr>
        <th><Checkbox aria-label="Selecionar todos os romaneios prontos" disabled={!selectableIds.length} checked={selectableIds.length > 0 && selectableIds.every((id) => sel.includes(id))} onCheckedChange={(v) => toggle(selectableIds, v === true)} /></th>
        {th("romaneio", "Romaneio")}{th("data", "Data")}<th className="text-right">Notas</th>{th("clientes", "Clientes")}{th("cidades", "Cidades")}{th("entrega", "Última entrega")}
        <th className="text-right">Peso</th><th className="text-right">Devolvido</th><th className="text-right">Frete</th>{th("situacao", "Situação")}
      </tr></thead>
      {list.map((l) => {
        const t = totals(l); const ids = idsOf(l); const why = block(l); const isOpen = open.includes(l.key); const name = label(l);
        const flip = () => setOpen(isOpen ? open.filter((k) => k !== l.key) : [...open, l.key]);
        return <tbody key={l.key}>
          <tr className="cursor-pointer" onClick={flip}>
            <td onClick={(e) => e.stopPropagation()}><Checkbox aria-label={`Selecionar romaneio ${name}`} disabled={!!why} title={why ?? undefined} checked={ids.every((id) => sel.includes(id))} onCheckedChange={(v) => toggle(ids, v === true)} /></td>
            <td className="font-semibold whitespace-nowrap"><button type="button" className="flex items-center gap-1" aria-expanded={isOpen} aria-label={`${isOpen ? "Ocultar" : "Ver"} notas do romaneio ${name}`} onClick={(e) => { e.stopPropagation(); flip(); }}>{isOpen ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}{name}</button></td>
            <td>{getters["data"]!(l)}</td>
            <td className="text-right whitespace-nowrap">{l.pendentes.length}{l.notas.length !== l.pendentes.length && <span className="text-xs text-muted-foreground"> de {l.notas.length}</span>}</td>
            <td className="max-w-64 truncate" title={getters["clientes"]!(l)}>{getters["clientes"]!(l)}</td>
            <td className="max-w-56 truncate" title={getters["cidades"]!(l)}>{getters["cidades"]!(l)}</td>
            <td>{getters["entrega"]!(l)}</td>
            <td className="text-right">{fmtNum(t.peso, 2)}</td>
            <td className="text-right">{t.devolvido > 0 ? fmtNum(t.devolvido, 2) : "—"}</td>
            <td className="text-right">{t.frete === null ? <span className="text-warning-tint-foreground font-semibold">Cálculo pendente</span> : <><b>{fmtBRL(t.frete)}</b>{t.desconto > 0 && <div className="text-[10px] text-muted-foreground">devolução − {fmtBRL(t.desconto)}</div>}</>}</td>
            <td className={why ? "text-warning-tint-foreground" : "text-success-ink"}>{why ?? "Pronto para enviar"}</td>
          </tr>
          {isOpen && <tr><td colSpan={11} className="bg-muted/40 p-2"><table className="table-erp" aria-label={`Notas do romaneio ${name}`}>
            <thead><tr><th>NF</th><th>Cliente</th><th>Cidade / UF</th><th>Entrega</th><th className="text-right">Peso</th><th className="text-right">Devolvido</th><th className="text-right">Peso líquido</th><th className="text-right">Frete</th><th>Situação</th></tr></thead>
            <tbody>{l.notas.map((r) => { const n = note(r); const a = amount(r); const st = stageOf(r);
              return <Fragment key={r.id}><tr>
                <td className="font-mono"><NotaLink id={n.id} numero={n.numero} /></td><td title={n.cliente}>{alias(n.cliente, n.cnpj_destinatario)}</td><td>{n.cidade}/{n.uf}</td><td>{day(r.data_entrega)}</td>
                <td className="text-right">{fmtNum(a.peso, 2)}</td><td className="text-right">{a.devolvido > 0 ? fmtNum(a.devolvido, 2) : "—"}</td><td className="text-right">{fmtNum(a.liquido, 2)}</td>
                <td className="text-right">{st !== "pendente" ? "—" : !r.calculado ? <span className="text-warning-tint-foreground font-semibold">Cálculo pendente</span> : <>{r.raw.valor_manual != null ? <EditableFreight items={[{ id: n.id, numero: n.numero, finance: r.raw }]}>{fmtBRL(r.valor_frete)}</EditableFreight> : <button type="button" className="underline decoration-dotted" onClick={() => onMemory(r.raw.calculos_frete?.memoria)}>{fmtBRL(r.valor_frete)}</button>}{a.desconto > 0 && <div className="text-[10px] text-muted-foreground">era {fmtBRL(a.original)}</div>}</>}</td>
                <td>{st === "pendente" ? pendingReturn.has(n.id) ? <span className="text-warning-tint-foreground">Devolução aguardando conferência</span> : "Entregue" : st === "enviada" ? "Já enviada para cobrança" : st === "paga" ? "Já paga" : NOTE_STATUS[n.status] ?? "Aguardando entrega"}</td>
              </tr></Fragment>; })}</tbody>
          </table></td></tr>}
        </tbody>;
      })}
      {!list.length && <tbody><tr><td colSpan={11} className="text-center text-muted-foreground py-6">{lines.length ? "Nenhum romaneio corresponde aos filtros." : "Nenhum romaneio pendente de envio."}</td></tr></tbody>}
    </table></div>
  </>;
}
