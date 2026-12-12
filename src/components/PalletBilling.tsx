import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Printer, Settings2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FilterTh } from "@/components/ColumnFilter";
import { CanhotoButtons, useCanhotosAprovados } from "@/components/Canhoto";
import { NotaLink } from "@/components/Consulta";
import { EditableFreight } from "@/components/ManualFreight";
import { useClientAliases } from "@/hooks/useClientAliases";
import { applyColumnFilters, cascadeOptions, hasActiveFilters, sortRows, type ColFilters, type ColSort, type Getters } from "@/lib/column-filters";
import { palletSheetTotals, parseAmount, suggestPallets } from "@/lib/supplier-billing";
import { COMPANY } from "@/lib/company";
import { openPalletSheet } from "@/lib/pallet-sheet";
import type { FinRow } from "@/lib/billing";
import { fmtBRL, fmtDate, fmtNum } from "@/lib/format";

type Row = FinRow & { raw: any };
export type PalletInfo = { pallets: number | null; valor_pallet: number | null; descarga: number };
export type PalletSupplier = { id: string | null; nome: string; valor_pallet: number | null; valor_carrada: number | null };
const day = (v: string | null | undefined) => (v ? fmtDate(v.slice(0, 10) + "T12:00") : "—");
const nota = (r: Row) => r.raw.notas_fiscais ?? {};
const plain = (v: number | null | undefined) => (v == null ? "" : String(v).replace(".", ","));

/** A typed amount saved when the field loses focus; shows the stored value again when saving fails. */
function AmountInput({ label, value, placeholder, save, className = "w-20" }: { label: string; value: number | null; placeholder?: string; save: (v: number | null) => Promise<boolean>; className?: string }) {
  const stored = plain(value);
  const [v, setV] = useState(stored);
  const [seen, setSeen] = useState(stored);
  if (seen !== stored) { setSeen(stored); setV(stored); }
  async function commit() {
    const n = parseAmount(v);
    if (Number.isNaN(n)) { toast.error("Informe um valor válido"); setV(stored); return; }
    if ((n ?? null) === (value ?? null)) { setV(stored); return; }
    if (!(await save(n))) setV(stored);
  }
  return <Input aria-label={label} inputMode="decimal" placeholder={placeholder} className={`h-7 text-right ${className}`} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />;
}

/** Pending billing of a pallet-billed supplier (JM Cajuína): pallets typed per note, a printed sheet instead of an invoice. */
export function PalletPending({ rows, stageOf, pallets, supplier, sel, setSel, busy, onSend }: {
  rows: Row[]; stageOf: (r: Row) => string | null; pallets: Map<string, PalletInfo>; supplier: PalletSupplier;
  sel: string[]; setSel: (ids: string[]) => void; busy: boolean; onSend: (extras: { carrada: number; descarga: number }) => void;
}) {
  const qc = useQueryClient();
  const alias = useClientAliases();
  const canhotos = useCanhotosAprovados();
  const [q, setQ] = useState("");
  const [cf, setCf] = useState<ColFilters>({});
  const [sort, setSort] = useState<ColSort>(null);
  const [params, setParams] = useState<{ pallet: string; carrada: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [carradaTyped, setCarradaTyped] = useState<{ key: string; value: string } | null>(null);
  const pend = useMemo(() => rows.filter((r) => stageOf(r) === "pendente"), [rows, stageOf]);
  const info = (r: Row): PalletInfo => pallets.get(nota(r).id) ?? { pallets: null, valor_pallet: null, descarga: 0 };
  const priceOf = (r: Row) => info(r).valor_pallet ?? supplier.valor_pallet;
  const get: Getters<Row> = {
    nf: (r) => String(nota(r).numero ?? ""),
    cliente: (r) => alias(nota(r).cliente, nota(r).cnpj_destinatario) ?? "",
    cidade: (r) => `${nota(r).cidade ?? ""}/${nota(r).uf ?? ""}`,
    entrega: (r) => day(r.data_entrega),
    carga: (r) => String(nota(r).carga_entrada?.numero_transporte ?? ""),
  };
  const numeric = { entrega: (r: Row) => Date.parse(r.data_entrega || "1970-01-01"), volumes: (r: Row) => Number(nota(r).volumes ?? 0), frete: (r: Row) => r.valor_frete };
  const base = pend.filter((r) => !q || Object.values(get).some((g) => g(r).toLowerCase().includes(q.toLowerCase())));
  const list = sortRows(applyColumnFilters(base, cf, get), sort, get, numeric);
  const th = (key: string, label: string) => <FilterTh label={label} colKey={key} options={() => cascadeOptions(base, cf, get, key)} filters={cf} setFilters={setCf} sort={sort} setSort={setSort} />;
  const chosen = pend.filter((r) => sel.includes(r.id));
  const pendingCalc = chosen.some((r) => !r.calculado);
  // one fixed industry → depot freight for each inbound load in the selection
  const carradas = new Set(chosen.map((r) => nota(r).carga_entrada_id ?? `nota:${nota(r).id}`)).size;
  const selKey = [...sel].sort().join(",");
  const carradaDefault = (supplier.valor_carrada ?? 0) * carradas;
  const typed = carradaTyped?.key === selKey ? parseAmount(carradaTyped.value) : null;
  const carrada = typed != null && !Number.isNaN(typed) ? typed : carradaDefault;
  const totals = palletSheetTotals(chosen.map((r) => ({ pallets: info(r).pallets ?? 0, frete: r.calculado ? r.valor_frete : 0, descarga: info(r).descarga })), chosen.length ? carrada : 0);

  async function save(r: Row, patch: Partial<PalletInfo>) {
    const cur = info(r);
    const next = { ...cur, ...patch };
    if (next.pallets != null && next.pallets > 0 && next.valor_pallet == null) next.valor_pallet = supplier.valor_pallet;
    if (next.pallets != null && next.pallets > 0 && next.valor_pallet == null) { toast.error("Informe o valor do pallet (ou cadastre em Parâmetros)"); return false; }
    const res = await supabase.rpc("definir_pallets_nota", { _nota: nota(r).id, _pallets: next.pallets as number, _valor_pallet: next.valor_pallet as number, _descarga: next.descarga ?? 0 });
    if (res.error) { toast.error(res.error.message); return false; }
    qc.invalidateQueries({ queryKey: ["finance-billing"] });
    qc.invalidateQueries({ queryKey: ["consulta-nota-extra", nota(r).id] });
    return true;
  }
  async function saveParams() {
    if (!params || !supplier.id) return;
    const p = parseAmount(params.pallet), c = parseAmount(params.carrada);
    if (Number.isNaN(p) || Number.isNaN(c)) { toast.error("Informe valores válidos"); return; }
    setSaving(true);
    const res = await supabase.rpc("definir_parametros_pallet", { _fornecedor: supplier.id, _valor_pallet: p as number, _valor_carrada: c as number });
    setSaving(false);
    if (res.error) { toast.error(res.error.message); return; }
    toast.success("Parâmetros salvos. Valem para os próximos pallets informados.");
    setParams(null); qc.invalidateQueries({ queryKey: ["finance-billing"] });
  }
  function print() {
    const ordered = list.filter((r) => sel.includes(r.id));
    const ok = openPalletSheet({
      fornecedor: supplier.nome, carrada, carradas, pix: { favorecido: COMPANY.nome, pix: COMPANY.cnpj, tipo_chave: "CNPJ" },
      rows: ordered.map((r) => ({ cliente: get["cliente"]!(r), cidade: get["cidade"]!(r), nf: get["nf"]!(r), entrega: day(r.data_entrega), volumes: Number(nota(r).volumes ?? 0), pallets: info(r).pallets ?? 0, valorPallet: priceOf(r) ?? 0, frete: r.valor_frete, descarga: info(r).descarga })),
    });
    if (!ok) toast.error("Permita pop-ups para imprimir a folha");
  }

  return <>
    <div className="flex flex-wrap gap-2 items-end mb-2">
      <Input aria-label="Buscar nas pendentes" className="h-9 w-56" placeholder="Buscar NF, cliente, cidade..." value={q} onChange={(e) => setQ(e.target.value)} />
      {(hasActiveFilters(cf) || sort) && <Button size="sm" variant="ghost" onClick={() => { setCf({}); setSort(null); }}><X className="mr-1 h-4 w-4" />Limpar filtros</Button>}
      <Button variant="outline" disabled={!supplier.id} onClick={() => setParams({ pallet: plain(supplier.valor_pallet), carrada: plain(supplier.valor_carrada) })}><Settings2 className="mr-1 h-4 w-4" />Parâmetros</Button>
      <div className="ml-auto">
        <Label className="text-[11px]">Frete indústria → depósito (R$){carradas > 1 ? ` · ${carradas} carradas` : ""}</Label>
        <Input aria-label="Frete indústria → depósito" inputMode="decimal" disabled={!chosen.length} className="h-9 w-40 text-right" value={carradaTyped?.key === selKey ? carradaTyped.value : chosen.length ? plain(carradaDefault) : ""} onChange={(e) => setCarradaTyped({ key: selKey, value: e.target.value })} />
      </div>
      <Button variant="outline" disabled={!chosen.length || pendingCalc || Number.isNaN(typed)} onClick={print}><Printer className="mr-1 h-4 w-4" />Imprimir folha</Button>
      <Button disabled={!chosen.length || pendingCalc || busy || Number.isNaN(typed)} onClick={() => onSend({ carrada, descarga: totals.descarga })}>Marcar como enviada</Button>
    </div>
    <div className="mb-2 text-sm flex flex-wrap gap-x-5 gap-y-1">
      <span>{chosen.length} nota(s) · {fmtNum(totals.pallets, Number.isInteger(totals.pallets) ? 0 : 2)} pallet(s)</span>
      <span>Frete: <b>{fmtBRL(totals.frete)}</b></span><span>Descarga: <b>{fmtBRL(totals.descarga)}</b></span><span>Indústria → depósito: <b>{fmtBRL(totals.carrada)}</b></span>
      <span>Total da folha: <b>{fmtBRL(totals.total)}</b></span>
      {pendingCalc && <span className="text-warning-foreground">Informe os pallets de todas as notas marcadas</span>}
    </div>
    <div className="bg-card border rounded-md overflow-auto"><table className="table-erp min-w-max">
      <thead><tr>
        <th><Checkbox aria-label="Selecionar todas" checked={list.length > 0 && list.every((r) => sel.includes(r.id))} onCheckedChange={(v) => setSel(v === true ? [...new Set([...sel, ...list.map((r) => r.id)])] : sel.filter((id) => !list.some((r) => r.id === id)))} /></th>
        {th("nf", "NF")}{th("cliente", "Cliente")}{th("cidade", "Cidade / UF")}{th("entrega", "Entrega")}{th("carga", "Carga")}
        <th className="text-right">Volumes</th><th className="text-right">Pallets</th><th className="text-right">Valor do pallet</th><th className="text-right">Frete</th><th className="text-right">Descarga no cliente</th><th>Canhoto</th>
      </tr></thead>
      <tbody>{list.map((r) => { const n = nota(r); const i = info(r); const hint = suggestPallets(n.volumes); return <tr key={r.id}>
        <td><Checkbox aria-label={`Selecionar NF ${n.numero}`} checked={sel.includes(r.id)} onCheckedChange={(v) => setSel(v === true ? [...sel, r.id] : sel.filter((x) => x !== r.id))} /></td>
        <td className="font-mono"><NotaLink id={n.id} numero={n.numero} /></td><td title={n.cliente}>{get["cliente"]!(r)}</td><td>{get["cidade"]!(r)}</td><td>{day(r.data_entrega)}</td><td>{get["carga"]!(r) || "—"}</td>
        <td className="text-right">{fmtNum(n.volumes)}</td>
        <td className="text-right"><AmountInput label={`Pallets NF ${n.numero}`} value={i.pallets} placeholder={hint ? `≈ ${hint}` : ""} save={(v) => save(r, { pallets: v })} className="w-16" /></td>
        <td className="text-right"><AmountInput label={`Valor do pallet NF ${n.numero}`} value={priceOf(r)} save={(v) => save(r, { valor_pallet: v ?? supplier.valor_pallet })} className="w-24" /></td>
        <td className="text-right">{!r.calculado ? <span className="text-warning-foreground font-semibold">Informe os pallets</span> : r.raw.valor_manual != null ? <EditableFreight items={[{ id: n.id, numero: n.numero, finance: r.raw }]}>{fmtBRL(r.valor_frete)}</EditableFreight> : <b>{fmtBRL(r.valor_frete)}</b>}</td>
        <td className="text-right"><AmountInput label={`Descarga no cliente NF ${n.numero}`} value={i.descarga || null} save={(v) => save(r, { descarga: v ?? 0 })} className="w-24" /></td>
        <td><CanhotoButtons canhoto={canhotos.get(n.id)} numero={n.numero} /></td>
      </tr>; })}
        {!list.length && <tr><td colSpan={12} className="text-center text-muted-foreground py-6">Nenhuma nota pendente de envio.</td></tr>}</tbody>
    </table></div>
    <Dialog open={!!params} onOpenChange={(o) => !o && !saving && setParams(null)}><DialogContent className="max-w-sm"><DialogHeader><DialogTitle>Parâmetros da cobrança por pallet</DialogTitle></DialogHeader>
      {params && <div className="space-y-2">
        <div><Label>Valor de cada pallet (R$)</Label><Input aria-label="Valor de cada pallet" inputMode="decimal" value={params.pallet} onChange={(e) => setParams({ ...params, pallet: e.target.value })} /></div>
        <div><Label>Frete indústria → depósito, por carrada (R$)</Label><Input aria-label="Frete indústria → depósito por carrada" inputMode="decimal" value={params.carrada} onChange={(e) => setParams({ ...params, carrada: e.target.value })} /></div>
        <p className="text-xs text-muted-foreground">Notas que já têm pallets informados mantêm o valor que foi gravado nelas.</p>
      </div>}
      <DialogFooter><Button disabled={saving} onClick={saveParams}>Salvar</Button></DialogFooter>
    </DialogContent></Dialog>
  </>;
}
