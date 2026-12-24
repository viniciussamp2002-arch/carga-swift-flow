import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ClipboardCopy, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { FilterTh } from "@/components/ColumnFilter";
import { NotaLinks } from "@/components/Consulta";
import { EspelhoImportButton } from "@/components/EspelhoImport";
import { useClientAliases } from "@/hooks/useClientAliases";
import { applyColumnFilters, cascadeOptions, hasActiveFilters, sortRows, type ColFilters, type ColSort, type Getters } from "@/lib/column-filters";
import { billingLines, copyGroup, joinDistinct, lineReady, spreadsheetText, teresinaSheetRow, type BillingLine } from "@/lib/supplier-billing";
import { suggestBillingDocument } from "@/lib/billing-doc";
import type { FinRow } from "@/lib/billing";
import { fmtBRL, fmtDate, fmtNum } from "@/lib/format";

type Row = FinRow & { raw: any };
type Line = BillingLine<Row>;
const day = (v: string | null | undefined) => (v ? fmtDate(v.slice(0, 10) + "T12:00") : "—");
const nota = (r: Row) => r.raw.notas_fiscais ?? {};
type Ref = { dff: string; chave_cte: string };
/** Opens with the newest load on top. */
const DEFAULT_SORT: ColSort = { key: "carga", dir: "desc", default: true };
const money = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** One editable value shared by every note of the line; empty when the notes disagree, so typing replaces all of them. */
function LineInput({ label, value, save, className = "w-28" }: { label: string; value: string; save: (v: string) => Promise<string | null>; className?: string }) {
  const [v, setV] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) { setSeen(value); setV(value); }
  async function commit() {
    const next = v.trim();
    if (next === value) return;
    const error = await save(next);
    if (error) { toast.error(error); setV(value); }
  }
  return <Input aria-label={label} className={`h-7 ${className}`} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />;
}

/** Pending billing of Piracanjuba: one line per import group, sendable only when the whole group is delivered, ready to paste into their spreadsheet. */
export function PiracanjubaPending({ rows, stageOf, docs, dff, cnpj, sel, setSel, busy, onSend, onMemory }: {
  rows: Row[]; stageOf: (r: Row) => string | null; docs: Map<string, any>; dff: Map<string, Ref>; cnpj: string | null | undefined;
  sel: string[]; setSel: (ids: string[]) => void; busy: boolean; onSend: () => void; onMemory: (m: any) => void;
}) {
  const qc = useQueryClient();
  const alias = useClientAliases();
  const [q, setQ] = useState("");
  const [cf, setCf] = useState<ColFilters>({});
  const [sort, setSort] = useState<ColSort>(DEFAULT_SORT);
  const lines = useMemo(() => billingLines(rows, { id: (r) => r.id, grupo: (r) => nota(r).grupo_importacao, stage: stageOf }), [rows, stageOf]);
  const cteOf = (l: Line) => joinDistinct(l.notas.map((r) => docs.get(nota(r).id)?.numero));
  const dffOf = (l: Line) => joinDistinct(l.notas.map((r) => dff.get(nota(r).id)?.dff));
  const chaveOf = (l: Line) => joinDistinct(l.notas.map((r) => dff.get(nota(r).id)?.chave_cte));
  const shared = (l: Line, pick: (id: string) => string) => { const first = pick(nota(l.notas[0]!).id); return l.notas.every((r) => pick(nota(r).id) === first) ? first : ""; };
  const cargaOf = (l: Line) => joinDistinct(l.notas.map((r) => nota(r).carga_entrada?.numero_transporte));
  const nfsOf = (l: Line) => l.notas.map((r) => String(nota(r).numero ?? "")).join(" / ");
  const entregaOf = (l: Line) => l.pendentes.map((r) => r.data_entrega ?? "").sort().at(-1) ?? "";
  const get: Getters<Line> = {
    nf: nfsOf,
    cliente: (l) => alias(nota(l.notas[0]!).cliente, nota(l.notas[0]!).cnpj_destinatario) ?? "",
    cidade: (l) => `${nota(l.notas[0]!).cidade ?? ""}/${nota(l.notas[0]!).uf ?? ""}`,
    entrega: (l) => day(entregaOf(l)),
    carga: cargaOf, cte: cteOf, dff: dffOf, chave: chaveOf,
    situacao: (l) => (lineReady(l) ? "Pronta para enviar" : "Falta entregar"),
  };
  const numeric = { entrega: (l: Line) => Date.parse(entregaOf(l) || "1970-01-01"), peso: (l: Line) => l.notas.reduce((s, r) => s + Number(nota(r).peso ?? 0), 0), frete: (l: Line) => l.pendentes.reduce((s, r) => s + r.valor_frete, 0) };
  const base = lines.filter((l) => !q || Object.values(get).some((g) => g(l).toLowerCase().includes(q.toLowerCase())));
  const list = sortRows(applyColumnFilters(base, cf, get), sort, get, numeric);
  const th = (key: string, label: string) => <FilterTh label={label} colKey={key} options={() => cascadeOptions(base, cf, get, key)} filters={cf} setFilters={setCf} sort={sort} setSort={setSort} />;
  const isTeresina = (l: Line) => l.notas.every((r) => suggestBillingDocument(nota(r).cidade, nota(r).uf) === "nfse");
  const sections = [{ key: "teresina", label: "Teresina · nota fiscal de serviço", lines: list.filter(isTeresina) }, { key: "outras", label: "Demais cidades · CT-e", lines: list.filter((l) => !isTeresina(l)) }].filter((s) => s.lines.length);
  const sortChanged = sort?.key !== DEFAULT_SORT!.key || sort?.dir !== DEFAULT_SORT!.dir || !!sort?.then?.length;
  const ids = (l: Line) => l.pendentes.map((r) => r.id);
  const isSel = (l: Line) => ids(l).every((id) => sel.includes(id));
  const chosen = lines.filter((l) => lineReady(l) && isSel(l));
  const total = chosen.reduce((s, l) => s + numeric.frete(l), 0);
  const pendingCalc = chosen.some((l) => l.pendentes.some((r) => !r.calculado));
  const toggle = (l: Line, on: boolean) => setSel(on ? [...new Set([...sel, ...ids(l)])] : sel.filter((id) => !ids(l).includes(id)));
  /** Shows the typed value at once (so an immediate copy already carries it) and then reloads the records. */
  const CLOSED = ["conferido", "pronto_faturamento", "faturado"];
  const espelhoNotes = rows.filter((r) => nota(r).id).map((r) => { const st = stageOf(r); return { id: nota(r).id as string, numero: String(nota(r).numero ?? ""), frete: r.calculado ? r.valor_frete : null, locked: st === "enviada" || st === "paga" || CLOSED.includes(String(r.raw.estado_frete ?? "")), dff: dff.get(nota(r).id)?.dff ?? "" }; });
  const patch = (field: "docs" | "dff", entries: [string, unknown][]) => {
    qc.setQueryData(["finance-billing"], (old: any) => old && { ...old, [field]: new Map([...old[field], ...entries]) });
    qc.invalidateQueries({ queryKey: ["finance-billing"] });
  };

  async function saveCte(l: Line, numero: string) {
    if (!numero) return "Informe o número do CT-e / NFS-e";
    const values = l.notas.map((x) => { const n = nota(x); return { nota_id: n.id as string, tipo: (docs.get(n.id)?.tipo ?? suggestBillingDocument(n.cidade, n.uf)) as string, numero }; });
    const r = await supabase.from("documentos_cobranca_nota").upsert(values);
    if (r.error) return r.error.message;
    toast.success(l.notas.length > 1 ? `Documento registrado nas ${l.notas.length} notas` : "Documento registrado");
    // the database drops the access key of the previous CT-e when the number changes
    qc.setQueryData(["finance-billing"], (old: any) => old && { ...old, dff: new Map([...old.dff, ...values.filter((v) => old.docs.get(v.nota_id)?.numero !== v.numero && old.dff.has(v.nota_id)).map((v) => [v.nota_id, { ...old.dff.get(v.nota_id), chave_cte: "" }] as const)]) });
    patch("docs", values.map((v) => [v.nota_id, v])); return null;
  }
  async function saveDff(l: Line, value: string) {
    const r = await supabase.from("notas_dff").upsert(l.notas.map((x) => ({ nota_id: nota(x).id as string, dff: value })));
    if (r.error) return r.error.message;
    toast.success(value ? "DFF registrado" : "DFF removido"); patch("dff", l.notas.map((x) => [nota(x).id as string, { dff: value, chave_cte: dff.get(nota(x).id)?.chave_cte ?? "" }])); return null;
  }
  async function saveChave(l: Line, value: string) {
    const chave = value.replace(/\D/g, "");
    if (value && chave.length !== 44) return "A chave de acesso do CT-e tem 44 dígitos";
    const r = await supabase.from("notas_dff").upsert(l.notas.map((x) => ({ nota_id: nota(x).id as string, chave_cte: chave })));
    if (r.error) return r.error.message;
    toast.success(chave ? "Chave do CT-e registrada" : "Chave do CT-e removida"); patch("dff", l.notas.map((x) => [nota(x).id as string, { dff: dff.get(nota(x).id)?.dff ?? "", chave_cte: chave }])); return null;
  }
  async function copy() {
    const picked = list.filter((l) => lineReady(l) && isSel(l));
    const group = copyGroup(picked.map(isTeresina));
    if (!group) return;
    if (group === "misturado") { toast.error(`Cópia recusada: há ${picked.filter(isTeresina).length} linha(s) de Teresina marcada(s) junto com outras cidades. Teresina vai em planilha separada; marque só Teresina ou só as demais.`, { duration: 10000 }); return; }
    const valor = (l: Line) => (l.pendentes.every((r) => r.calculado) ? money(numeric.frete(l)) : "");
    const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza" });
    const text = spreadsheetText(group === "teresina"
      ? picked.map((l) => teresinaSheetRow({ nfs: cteOf(l), emissao: hoje, valor: valor(l), dff: dffOf(l), of: cargaOf(l), notas: nfsOf(l), peso: money(numeric.peso(l)) }, cnpj))
      : picked.map((l) => [cargaOf(l), nfsOf(l), valor(l), dffOf(l), cteOf(l), chaveOf(l)]));
    try { await navigator.clipboard.writeText(text); } catch { toast.error("Não foi possível copiar. Permita o acesso à área de transferência."); return; }
    const missing = picked.filter((l) => !cteOf(l) || !dffOf(l) || !cargaOf(l) || (group === "outras" && !chaveOf(l))).length;
    toast.success(group === "teresina"
      ? `${picked.length} linha(s) de Teresina copiada(s). Cole na primeira célula da linha (coluna Descrição) com Ctrl+V.${missing ? ` ${missing} com NFS, DFF ou carga em branco.` : ""}`
      : `${picked.length} linha(s) copiada(s). Cole na planilha com Ctrl+V.${missing ? ` ${missing} com carga, DFF, CT-e ou chave em branco.` : ""}`);
  }

  return <>
    <div className="flex flex-wrap gap-2 items-center mb-2">
      <Input aria-label="Buscar nas pendentes" className="h-9 w-64" placeholder="Buscar NF, cliente, carga, CT-e, DFF..." value={q} onChange={(e) => setQ(e.target.value)} />
      {(hasActiveFilters(cf) || sortChanged) && <Button size="sm" variant="ghost" onClick={() => { setCf({}); setSort(DEFAULT_SORT); }}><X className="mr-1 h-4 w-4" />Limpar filtros</Button>}
      <div className="ml-auto text-sm">{chosen.length} linha(s) · <b>{fmtBRL(total)}</b>{pendingCalc && <span className="text-warning-tint-foreground"> · há cálculo pendente</span>}</div>
      <EspelhoImportButton notes={espelhoNotes} />
      <Button variant="outline" disabled={!chosen.length} onClick={copy} title="Copia as linhas marcadas. Teresina é copiada à parte, no modelo da planilha de capitais"><ClipboardCopy className="mr-1 h-4 w-4" />Copiar para a planilha</Button>
      <Button disabled={!chosen.length || pendingCalc || busy} onClick={onSend}>Marcar como enviada</Button>
    </div>
    <div className="bg-card border rounded-md overflow-auto"><table className="table-erp min-w-max">
      <thead><tr>
        <th></th>
        {th("carga", "Carga")}{th("nf", "Notas")}<th className="text-right">Frete</th>{th("dff", "DFF")}{th("cte", "CT-e / NFS-e")}{th("chave", "Chave do CT-e")}{th("cliente", "Cliente")}{th("cidade", "Cidade / UF")}{th("entrega", "Entrega")}
        <th className="text-right">Peso</th>{th("situacao", "Situação")}
      </tr></thead>
      <tbody>{sections.flatMap((s) => { const ready = s.lines.filter(lineReady); return [<tr key={s.key} className="bg-muted">
        <td><Checkbox aria-label={`Selecionar as linhas prontas de ${s.label}`} disabled={!ready.length} checked={ready.length > 0 && ready.every(isSel)} onCheckedChange={(v) => setSel(v === true ? [...new Set([...sel, ...ready.flatMap(ids)])] : sel.filter((id) => !s.lines.flatMap(ids).includes(id)))} /></td>
        <td colSpan={11} className="font-semibold">{s.label} <span className="font-normal text-muted-foreground">· {s.lines.length} linha(s)</span></td>
      </tr>, ...s.lines.map((l) => { const first = nota(l.notas[0]!); const ok = lineReady(l); const calc = l.pendentes.every((r) => r.calculado); const one = l.notas.length === 1 ? l.notas[0]! : null; return <tr key={l.key} className={ok ? "" : "text-muted-foreground"}>
        <td><Checkbox aria-label={`Selecionar NF ${nfsOf(l)}`} disabled={!ok} checked={ok && isSel(l)} onCheckedChange={(v) => toggle(l, v === true)} /></td>
        <td>{cargaOf(l) || "—"}</td>
        <td className="font-mono"><NotaLinks notas={l.notas.map((r) => ({ id: nota(r).id, numero: String(nota(r).numero ?? "?") }))} />{l.notas.length > 1 && <div className="font-sans text-[10px] text-muted-foreground">{l.notas.length} notas agrupadas</div>}</td>
        <td className="text-right">{!calc ? <span className="text-warning-tint-foreground font-semibold">Cálculo pendente</span> : one ? <button className="underline decoration-dotted" onClick={() => onMemory(one.raw.calculos_frete?.memoria)}>{fmtBRL(one.valor_frete)}</button> : fmtBRL(numeric.frete(l))}</td>
        <td><LineInput label={`DFF NF ${nfsOf(l)}`} value={shared(l, (id) => dff.get(id)?.dff ?? "")} save={(v) => saveDff(l, v)} /></td>
        <td><LineInput label={`CT-e / NFS-e NF ${nfsOf(l)}`} value={shared(l, (id) => docs.get(id)?.numero ?? "")} save={(v) => saveCte(l, v)} /></td>
        <td><LineInput className="w-44 font-mono text-[11px]" label={`Chave do CT-e NF ${nfsOf(l)}`} value={shared(l, (id) => dff.get(id)?.chave_cte ?? "")} save={(v) => saveChave(l, v)} /></td>
        <td title={first.cliente}>{get["cliente"]!(l)}</td><td>{get["cidade"]!(l)}</td><td>{day(entregaOf(l))}</td>
        <td className="text-right">{fmtNum(numeric.peso(l), 2)}</td>
        <td>{ok ? <span className="text-success-ink font-medium">Pronta para enviar</span> : <span className="text-destructive-ink font-medium" title="Todas as notas do agrupamento precisam estar entregues">Falta entregar NF {l.faltam.map((r) => nota(r).numero).join(", ")}</span>}</td>
      </tr>; })]; })}
        {!list.length && <tr><td colSpan={12} className="text-center text-muted-foreground py-6">Nenhuma nota pendente de envio.</td></tr>}</tbody>
    </table></div>
  </>;
}
