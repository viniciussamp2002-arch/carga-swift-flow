import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FilterTh } from "@/components/ColumnFilter";
import { NotaLink } from "@/components/Consulta";
import { PrintColumnsDialog, usePrintColumns } from "@/components/PrintColumns";
import { useClientAliases } from "@/hooks/useClientAliases";
import { applyColumnFilters, cascadeOptions, hasActiveFilters, sortRows, type ColFilters, type ColSort, type Getters } from "@/lib/column-filters";
import { CARUPLAST_PRINT_COLUMNS, CARUPLAST_RATES, caruplastCharge, caruplastSavedLines, caruplastUnloading, openCaruplastSheet, parseQty, type CaruplastQty, type CaruplastSheetRow } from "@/lib/caruplast-billing";
import type { Cobranca, FinRow, Item } from "@/lib/billing";
import { fmtBRL, fmtDate, fmtNum } from "@/lib/format";

type Row = FinRow & { raw: any };
const day = (v: string | null | undefined) => (v ? fmtDate(v.slice(0, 10) + "T12:00") : "—");
const nota = (r: Row) => r.raw.notas_fiscais ?? {};
const FIELDS: { key: keyof CaruplastQty; label: string; rate: number }[] = [
  { key: "paletes", label: "Paletização (paletes)", rate: CARUPLAST_RATES.paletizacao },
  { key: "paletesMadeira", label: "Paletes de madeira", rate: CARUPLAST_RATES.paleteMadeira },
  { key: "carretas", label: "Carretas", rate: CARUPLAST_RATES.carreta },
  { key: "trucks", label: "Trucks", rate: CARUPLAST_RATES.truck },
  { key: "tocos", label: "Tocos", rate: CARUPLAST_RATES.toco },
];
const EMPTY: Record<keyof CaruplastQty, string> = { paletes: "", paletesMadeira: "", carretas: "", trucks: "", tocos: "" };

function sheetRow(n: any, entrega: string | null, cliente: string, descarga: number): CaruplastSheetRow {
  return { nf: String(n.numero ?? ""), cliente, cidade: `${n.cidade ?? ""}/${n.uf ?? ""}`, entrega: day(entrega), peso: Number(n.peso ?? 0), valorNf: Number(n.valor ?? 0), descarga };
}

/** Pending billing of Caruplast: no registered freight rule; the charge is built from the agreement letter over the marked notes. */
export function CaruplastPending({ rows, stageOf, nome, sel, setSel, busy, onSend }: {
  rows: Row[]; stageOf: (r: Row) => string | null; nome: string; sel: string[]; setSel: (ids: string[]) => void; busy: boolean; onSend: (x: { qty: CaruplastQty; total: number }) => void;
}) {
  const alias = useClientAliases();
  const print = usePrintColumns("financeiro-caruplast", CARUPLAST_PRINT_COLUMNS);
  const [q, setQ] = useState("");
  const [cf, setCf] = useState<ColFilters>({});
  const [sort, setSort] = useState<ColSort>(null);
  const [typed, setTyped] = useState(EMPTY);
  const pend = useMemo(() => rows.filter((r) => stageOf(r) === "pendente"), [rows, stageOf]);
  const get: Getters<Row> = {
    nf: (r) => String(nota(r).numero ?? ""),
    cliente: (r) => alias(nota(r).cliente, nota(r).cnpj_destinatario) ?? "",
    cidade: (r) => `${nota(r).cidade ?? ""}/${nota(r).uf ?? ""}`,
    entrega: (r) => day(r.data_entrega),
  };
  const base = pend.filter((r) => !q || Object.values(get).some((g) => g(r).toLowerCase().includes(q.toLowerCase())));
  const list = sortRows(applyColumnFilters(base, cf, get), sort, get, { entrega: (r: Row) => Date.parse(r.data_entrega || "1970-01-01"), peso: (r: Row) => Number(nota(r).peso ?? 0) });
  const th = (key: string, label: string) => <FilterTh label={label} colKey={key} options={() => cascadeOptions(base, cf, get, key)} filters={cf} setFilters={setCf} sort={sort} setSort={setSort} />;
  const chosen = pend.filter((r) => sel.includes(r.id));
  const qty = Object.fromEntries(FIELDS.map((f) => [f.key, parseQty(typed[f.key])])) as CaruplastQty;
  const invalid = Object.values(qty).some(Number.isNaN);
  const charge = caruplastCharge(chosen.map((r) => nota(r).peso), invalid ? { paletes: 0, paletesMadeira: 0, carretas: 0, trucks: 0, tocos: 0 } : qty);
  const blocked = !chosen.length || invalid || charge.total <= 0;
  function doPrint() {
    const ordered = [...list.filter((r) => sel.includes(r.id)), ...chosen.filter((r) => !list.includes(r))];
    const ok = openCaruplastSheet(nome, ordered.map((r) => sheetRow(nota(r), r.data_entrega, get["cliente"]!(r), caruplastUnloading(nota(r).peso))), charge.lines, charge.total, print.selected);
    if (!ok) toast.error("Permita pop-ups para imprimir a folha");
  }
  return <>
    <div className="mb-2 rounded-md border bg-card p-3">
      <p className="mb-2 text-xs text-muted-foreground">Cobrança pela carta de acordo: descarga no depósito {fmtBRL(CARUPLAST_RATES.descargaTonelada)} por tonelada das notas marcadas. Informe os paletes e em quais carros o frete foi feito; com mais de um carro, os valores somam.</p>
      <div className="flex flex-wrap items-end gap-3">
        {FIELDS.map((f) => <div key={f.key}>
          <Label htmlFor={`caru-${f.key}`} className="text-[11px]">{f.label} · {fmtBRL(f.rate)}</Label>
          <Input id={`caru-${f.key}`} inputMode="numeric" placeholder="0" className="h-9 w-32 text-right" aria-invalid={Number.isNaN(qty[f.key])} value={typed[f.key]} onChange={(e) => setTyped({ ...typed, [f.key]: e.target.value })} />
        </div>)}
        <div className="ml-auto flex gap-2">
          <Button variant="outline" disabled={blocked} onClick={() => print.ask(doPrint)}><Printer className="mr-1 h-4 w-4" />Imprimir folha</Button>
          <Button disabled={blocked || busy} onClick={() => onSend({ qty, total: charge.total })}>Marcar como enviada</Button>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <span>{chosen.length} nota(s) · {fmtNum(chosen.reduce((s, r) => s + Number(nota(r).peso ?? 0), 0) / 1000, 2)} t</span>
        <span>Descarga no depósito: <b>{fmtBRL(charge.descarga)}</b></span>
        {charge.lines.map((l) => <span key={l.descricao}>{l.descricao}: <b>{fmtBRL(l.valor)}</b></span>)}
        <span>Total: <b>{fmtBRL(charge.total)}</b></span>
        {invalid && <span className="text-warning-tint-foreground">Informe quantidades inteiras</span>}
      </div>
    </div>
    <div className="flex flex-wrap gap-2 items-end mb-2">
      <Input aria-label="Buscar nas pendentes" className="h-9 w-56" placeholder="Buscar NF, cliente, cidade..." value={q} onChange={(e) => setQ(e.target.value)} />
      {(hasActiveFilters(cf) || sort) && <Button size="sm" variant="ghost" onClick={() => { setCf({}); setSort(null); }}><X className="mr-1 h-4 w-4" />Limpar filtros</Button>}
    </div>
    <div className="bg-card border rounded-md overflow-auto"><table className="table-erp min-w-max">
      <thead><tr>
        <th><Checkbox aria-label="Selecionar todas" checked={list.length > 0 && list.every((r) => sel.includes(r.id))} onCheckedChange={(v) => setSel(v === true ? [...new Set([...sel, ...list.map((r) => r.id)])] : sel.filter((id) => !list.some((r) => r.id === id)))} /></th>
        {th("nf", "NF")}{th("cliente", "Cliente")}{th("cidade", "Cidade / UF")}{th("entrega", "Entrega")}
        <th className="text-right">Peso (kg)</th><th className="text-right">Valor NF</th><th className="text-right">Descarga no depósito</th>
      </tr></thead>
      <tbody>{list.map((r) => { const n = nota(r); return <tr key={r.id}>
        <td><Checkbox aria-label={`Selecionar NF ${n.numero}`} checked={sel.includes(r.id)} onCheckedChange={(v) => setSel(v === true ? [...sel, r.id] : sel.filter((x) => x !== r.id))} /></td>
        <td className="font-mono"><NotaLink id={n.id} numero={n.numero} /></td><td title={n.cliente}>{get["cliente"]!(r)}</td><td>{get["cidade"]!(r)}</td><td>{day(r.data_entrega)}</td>
        <td className="text-right">{fmtNum(Number(n.peso ?? 0), 2)}</td><td className="text-right">{fmtBRL(Number(n.valor ?? 0))}</td><td className="text-right"><b>{fmtBRL(caruplastUnloading(n.peso))}</b></td>
      </tr>; })}
        {!list.length && <tr><td colSpan={8} className="text-center text-muted-foreground py-6">Nenhuma nota pendente de envio.</td></tr>}</tbody>
    </table></div>
    <PrintColumnsDialog cols={print} />
  </>;
}

/** Reprints a sent Caruplast charge from what was saved with it, never from today's rates. */
export function CaruplastReprint({ cobranca, items, fin, nome }: { cobranca: Cobranca; items: Item[]; fin: any[]; nome: string }) {
  const alias = useClientAliases();
  const print = usePrintColumns("financeiro-caruplast", CARUPLAST_PRINT_COLUMNS);
  function doPrint() {
    const rows = items.filter((i) => i.cobranca_id === cobranca.id && i.ativo).map((i) => { const n = fin.find((x) => x.id === i.financeiro_id); const nf = n?.notas_fiscais ?? {}; return sheetRow(nf, n?.data_entrega ?? null, alias(nf.cliente, nf.cnpj_destinatario) ?? "", Number(i.valor)); });
    const ok = openCaruplastSheet(nome, rows, caruplastSavedLines(cobranca.extras), Number(cobranca.valor_total), print.selected, [`Cobrança #${cobranca.numero} · enviada em ${day(cobranca.enviada_em)}`]);
    if (!ok) toast.error("Permita pop-ups para imprimir a folha");
  }
  return <><Button size="sm" variant="outline" onClick={() => print.ask(doPrint)}><Printer className="mr-1 h-4 w-4" />Imprimir folha</Button><PrintColumnsDialog cols={print} /></>;
}
