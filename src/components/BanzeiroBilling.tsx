import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Printer, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { FilterTh } from "@/components/ColumnFilter";
import { NotaLink } from "@/components/Consulta";
import { AmountInput, type Services } from "@/components/NoteServices";
import { PrintColumnsDialog, usePrintColumns } from "@/components/PrintColumns";
import { useClientAliases } from "@/hooks/useClientAliases";
import { applyColumnFilters, cascadeOptions, hasActiveFilters, sortRows, type ColFilters, type ColSort, type Getters } from "@/lib/column-filters";
import { BANZEIRO_PRICE, BANZEIRO_PRINT_COLUMNS, BANZEIRO_PRINT_DEFAULTS, banzeiroAmounts, banzeiroTotals, banzeiroUnloading, openBanzeiroSheet, type BanzeiroSheetRow } from "@/lib/banzeiro-billing";
import { parseAmount } from "@/lib/supplier-billing";
import { fmtBRL, fmtDate, fmtNum } from "@/lib/format";
import type { FinRow } from "@/lib/billing";
import type { SupplierDocumentParty } from "@/lib/supplier-document";
type Row = FinRow & { raw: any };
const note = (r: Row) => r.raw.notas_fiscais ?? {};
export function BanzeiroPending({ rows, price, services, supplier, sel, setSel, busy, onSend }: { rows: Row[]; price: number | null; services: Services; supplier: SupplierDocumentParty; sel: string[]; setSel: (ids: string[]) => void; busy: boolean; onSend: () => void }) {
  const alias = useClientAliases();
  const qc = useQueryClient();
  const cols = usePrintColumns("financeiro-banzeiro", BANZEIRO_PRINT_COLUMNS, BANZEIRO_PRINT_DEFAULTS);
  const [typed, setTyped] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [cf, setCf] = useState<ColFilters>({});
  const [sort, setSort] = useState<ColSort>(null);
  const value = typed ?? String(price ?? BANZEIRO_PRICE).replace(".", ",");
  const parsed = parseAmount(value);
  const sheet = (r: Row): BanzeiroSheetRow => { const n = note(r); const a = banzeiroAmounts(n.id, r.calculado ? r.valor_frete : null, services.manual, services.recibos); return { nf: String(n.numero ?? ""), cliente: alias(n.cliente, n.cnpj_destinatario) ?? "", cidade: `${n.cidade ?? ""}/${n.uf ?? ""}`, entrega: r.data_entrega ? fmtDate(r.data_entrega.slice(0, 10) + "T12:00") : "—", peso: Number(n.peso ?? 0), volumes: Number(n.volumes ?? 0), valorVolume: price ?? BANZEIRO_PRICE, descarga: a.descarga, frete: a.total ?? 0 }; };
  const get: Getters<Row> = { nf: (r) => sheet(r).nf, cliente: (r) => sheet(r).cliente, cidade: (r) => sheet(r).cidade, entrega: (r) => sheet(r).entrega, peso: (r) => fmtNum(sheet(r).peso, 2), volumes: (r) => note(r).volumes == null ? "Não informado" : fmtNum(sheet(r).volumes), descarga: (r) => fmtBRL(sheet(r).descarga), frete: (r) => r.calculado ? fmtBRL(sheet(r).frete) : "Cálculo pendente" };
  const base = rows.filter((r) => !q || Object.values(get).some((g) => g(r).toLowerCase().includes(q.toLowerCase())));
  const list = sortRows(applyColumnFilters(base, cf, get), sort, get, { peso: (r) => sheet(r).peso, volumes: (r) => sheet(r).volumes, descarga: (r) => sheet(r).descarga, frete: (r) => sheet(r).frete, entrega: (r) => Date.parse(r.data_entrega ?? "1970-01-01") });
  const chosen = list.filter((r) => sel.includes(r.id));
  const allChosen = rows.filter((r) => sel.includes(r.id));
  const totals = banzeiroTotals(allChosen.map(sheet));
  const changed = typed !== null && parsed !== (price ?? BANZEIRO_PRICE);
  const pending = allChosen.some((r) => !r.calculado);
  const apply = useMutation({ mutationFn: async () => {
    if (parsed == null || !Number.isFinite(parsed) || parsed < 0 || Math.round(parsed * 100) / 100 !== parsed) throw new Error("Informe um valor por volume válido, com até duas casas decimais");
    const res = await supabase.rpc("aplicar_frete_banzeiro", { _financeiros: allChosen.map((r) => r.id), _valor_volume: parsed });
    if (res.error) throw res.error;
  }, onSuccess: async () => { await Promise.all([qc.invalidateQueries({ queryKey: ["finance-billing"] }), qc.invalidateQueries({ queryKey: ["consulta-nota-extra"] })]); setTyped(null); toast.success("Valor por volume aplicado às notas selecionadas"); }, onError: (e) => toast.error(e.message) });
  async function saveDescarga(r: Row, valor: number | null) {
    const res = await supabase.rpc("definir_servico_nota", { _nota: note(r).id, _campo: "descarga", _valor: valor as number });
    await Promise.all([qc.invalidateQueries({ queryKey: ["finance-billing"] }), qc.invalidateQueries({ queryKey: ["consulta-nota-extra", note(r).id] })]);
    if (res.error) { toast.error(res.error.message); return false; }
    return true;
  }
  const locked = busy || apply.isPending;
  const disabled = !allChosen.length || pending || changed || locked;
  const th = (key: string, label: string) => <FilterTh label={label} colKey={key} options={() => cascadeOptions(base, cf, get, key)} filters={cf} setFilters={setCf} sort={sort} setSort={setSort} />;
  return <>
    <div className="flex flex-wrap items-end gap-2 mb-2">
      <div><Label htmlFor="banzeiro-volume">Valor por volume (R$)</Label><Input id="banzeiro-volume" inputMode="decimal" className="h-9 w-36" value={value} disabled={locked} onChange={(e) => setTyped(e.target.value)} /></div>
      <Button variant="outline" disabled={!allChosen.length || locked || parsed == null || !Number.isFinite(parsed) || parsed < 0} onClick={() => apply.mutate()}>Aplicar às selecionadas</Button>
      <Input aria-label="Buscar nas pendentes" className="h-9 w-56" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar NF, cliente, cidade..." />
      {(q || hasActiveFilters(cf) || sort) && <Button variant="ghost" onClick={() => { setQ(""); setCf({}); setSort(null); }}><X className="mr-1 h-4 w-4" />Limpar filtros</Button>}
      <Button variant="outline" disabled={disabled} onClick={() => cols.ask(() => { const ordered = [...chosen, ...allChosen.filter((r) => !chosen.includes(r))]; if (!openBanzeiroSheet(supplier, ordered.map(sheet), cols.selected)) toast.error("Permita pop-ups para imprimir a folha"); })}><Printer className="mr-1 h-4 w-4" />Imprimir folha</Button>
      <Button disabled={disabled} onClick={onSend}>Marcar como enviada</Button>
    </div>
    <p className="text-xs text-muted-foreground mb-2">Frete final = volumes × valor por volume + descarga. Aplicar atualiza o frete por volume somente nas notas selecionadas ainda não enviadas; o preço fica salvo para novas notas.</p>
    <p className="text-sm mb-2">{allChosen.length} nota(s) selecionada(s) · Peso: {fmtNum(totals.peso, 2)} kg · Volumes: {fmtNum(totals.volumes)} · Descarga: {fmtBRL(totals.descarga)} · Frete final: <b>{fmtBRL(totals.frete)}</b>{changed && " · Aplique o novo preço antes de imprimir ou enviar."}{pending && " · Há cálculo pendente."}</p>
    <div className="bg-card border rounded-md overflow-auto"><table className="table-erp min-w-max"><thead><tr>
      <th><Checkbox aria-label="Selecionar todas" checked={!!list.length && list.every((r) => sel.includes(r.id))} onCheckedChange={(v) => setSel(v === true ? [...new Set([...sel, ...list.map((r) => r.id)])] : sel.filter((id) => !list.some((r) => r.id === id)))} /></th>
      {th("nf", "NF")}{th("cliente", "Cliente")}{th("cidade", "Cidade / UF")}{th("entrega", "Entrega")}{th("peso", "Peso (kg)")}{th("volumes", "Volumes")}{th("descarga", "Descarga")}{th("frete", "Frete final")}
    </tr></thead><tbody>{list.map((r) => { const n = note(r); const s = sheet(r); const u = banzeiroUnloading(n.id, services.manual, services.recibos); return <tr key={r.id}>
      <td><Checkbox aria-label={`Selecionar NF ${n.numero}`} checked={sel.includes(r.id)} onCheckedChange={(v) => setSel(v === true ? [...new Set([...sel, r.id])] : sel.filter((id) => id !== r.id))} /></td>
      <td><NotaLink id={n.id} numero={n.numero} /></td><td>{s.cliente}</td><td>{s.cidade}</td><td>{s.entrega}</td><td className="text-right">{fmtNum(s.peso, 2)}</td><td className="text-right">{n.volumes == null ? "—" : fmtNum(s.volumes)}</td><td className="text-right"><AmountInput label={`Descarga NF ${n.numero}`} value={u.valor} save={(v) => saveDescarga(r, v)} className="w-24" />{u.recibos.length > 0 && <div className="text-[10px] text-muted-foreground">Recibo nº {u.recibos.join(", ")}</div>}</td><td className="text-right font-semibold" title={`Frete por volume ${fmtBRL(r.valor_frete)} + descarga ${fmtBRL(s.descarga)}`}>{r.calculado ? fmtBRL(s.frete) : "Cálculo pendente"}</td>
    </tr>; })}{!list.length && <tr><td colSpan={9} className="text-center text-muted-foreground py-6">Nenhuma nota corresponde aos filtros.</td></tr>}</tbody></table></div>
    <PrintColumnsDialog cols={cols} />
  </>;
}
