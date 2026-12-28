import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileCheck2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { numeroDaChave, parseCteXml, planCteLinks, type CteNote, type CtePlan, type ParsedCte } from "@/lib/cte-import";
import { BILLING_DOC_LABEL } from "@/lib/billing-doc";
import { fmtBRL, fmtDate } from "@/lib/format";
import { docLabel } from "@/lib/cte-import";
import { openConsulta } from "@/lib/consulta-store";

type Doc = { tipo: string; numero: string };
const chunks = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** Screen-only CT-e / NFS-e cell: shows the numbers already linked and opens the note still missing one, where it is typed. */
export function CteCell({ notas, docs }: { notas: { id: string; numero: string }[]; docs: Map<string, Doc> }) {
  const done = [...new Set(notas.map((n) => docLabel(docs.get(n.id))).filter(Boolean))];
  const missing = notas.filter((n) => !docs.get(n.id));
  const first = missing[0];
  return <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono">
    {done.length > 0 && <span>{done.join(", ")}</span>}
    {first && <button type="button" className="font-sans text-xs text-warning-tint-foreground underline decoration-dotted underline-offset-2" title={`Abrir a NF ${first.numero} para informar o CT-e / NFS-e`}
      onClick={(e) => { e.stopPropagation(); openConsulta({ kind: "nota", id: first.id }); }}>{notas.length > 1 ? `Falta em ${missing.length}` : "Informar"}</button>}
  </span>;
}

/** Transport document (CT-e / NFS-e) of every note, for table columns; empty for profiles without access to it. */
export function useNoteDocs() {
  const { canWrite, canFinance } = useAuth();
  const { data } = useQuery({
    queryKey: ["docs-cobranca", "mapa"], enabled: canWrite || canFinance,
    queryFn: async () => {
      const map = new Map<string, Doc>();
      for (let from = 0; ; from += 1000) {
        const r = await supabase.from("documentos_cobranca_nota").select("nota_id,tipo,numero").order("nota_id").range(from, from + 999);
        if (r.error) throw r.error;
        for (const d of r.data) map.set(d.nota_id, { tipo: d.tipo, numero: d.numero });
        if (r.data.length < 1000) break;
      }
      return map;
    },
  });
  return data ?? EMPTY_DOCS;
}
const EMPTY_DOCS = new Map<string, Doc>();

async function readFiles(files: File[]): Promise<{ plans: CtePlan[]; erros: string[] }> {
  const ctes: ParsedCte[] = []; const erros: string[] = [];
  for (const f of files) {
    const p = parseCteXml(await f.text());
    if ("error" in p) erros.push(`${f.name}: ${p.error}`);
    else if (ctes.some((c) => c.chave === p.chave)) erros.push(`${f.name}: CT-e ${p.numero} repetido nos arquivos escolhidos`);
    else ctes.push(p);
  }
  const keys = [...new Set(ctes.flatMap((c) => c.chaves_nfe))];
  const found = new Map<string, Omit<CteNote, "doc">>();
  for (const part of chunks(keys, 60)) {
    const [a, b] = await Promise.all([
      supabase.from("notas_fiscais").select("id,numero,chave_nfe,chaves_agrupadas").in("chave_nfe", part),
      supabase.from("notas_fiscais").select("id,numero,chave_nfe,chaves_agrupadas").overlaps("chaves_agrupadas", part),
    ]);
    if (a.error) throw a.error; if (b.error) throw b.error;
    for (const n of [...a.data, ...b.data]) found.set(n.id, n);
  }
  const docs = new Map<string, Doc>();
  for (const part of chunks([...found.keys()], 200)) {
    const r = await supabase.from("documentos_cobranca_nota").select("nota_id,tipo,numero").in("nota_id", part);
    if (r.error) throw r.error;
    for (const d of r.data) docs.set(d.nota_id, { tipo: d.tipo, numero: d.numero });
  }
  return { plans: planCteLinks(ctes, [...found.values()].map((n) => ({ ...n, doc: docs.get(n.id) ?? null }))), erros };
}

/** Reads CT-e XML files and writes the CT-e number on the notes each one carries, found by the NF-e access key. */
export function CteImportButton({ className = "h-9" }: { className?: string }) {
  const cte = useCteImport();
  if (!cte.allowed) return null;
  return <>{cte.element}<Button size="sm" variant="outline" className={className} disabled={cte.busy} onClick={cte.open} title="Ler os XML de CT-e e preencher o número nas notas fiscais de cada um"><FileCheck2 className="h-4 w-4 mr-1" />Importar CT-e</Button></>;
}
/** CT-e import without its own button: render `element` once and call `open` from a menu. */
export function useCteImport() {
  const { canWrite, canFinance } = useAuth();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<{ plans: CtePlan[]; erros: string[] } | null>(null);
  const [substituir, setSubstituir] = useState(false);

  async function pick(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    try { setSubstituir(false); setState(await readFiles(Array.from(files))); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível ler os arquivos"); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  }
  const plans = state?.plans ?? [];
  const targets = (p: CtePlan) => [...p.vincular, ...(substituir ? p.conflitos : [])];
  const total = plans.reduce((a, p) => a + targets(p).length, 0);
  const conflitos = plans.reduce((a, p) => a + p.conflitos.length, 0);

  async function confirmar() {
    setBusy(true);
    const erros: string[] = []; let notas = 0, docs = 0;
    for (const p of plans) {
      const ids = targets(p).map((n) => n.id);
      if (!ids.length) continue;
      const r = await supabase.rpc("vincular_documento_transporte", { _notas: ids, _tipo: "cte", _numero: p.cte.numero, _substituir: substituir });
      if (r.error) { erros.push(`CT-e ${p.cte.numero}: ${r.error.message}`); continue; }
      notas += ids.length; docs++;
      // The CT-e access key is kept beside each note for supplier spreadsheets; linking above clears any older key first.
      const k = await supabase.from("notas_dff").upsert([...ids, ...p.ja.map((n) => n.id)].map((nota_id) => ({ nota_id, chave_cte: p.cte.chave })));
      if (k.error) erros.push(`CT-e ${p.cte.numero}: número preenchido, mas a chave de acesso não foi guardada (${k.error.message})`);
    }
    setBusy(false);
    for (const key of ["docs-cobranca", "transporte-doc", "consulta-nota-extra", "finance-billing"]) qc.invalidateQueries({ queryKey: [key] });
    if (notas) toast.success(`${notas} nota(s) preenchida(s) com ${docs} CT-e`);
    if (erros.length) setState({ plans: [], erros }); else setState(null);
  }

  const nfs = (list: CteNote[], doc = false) => list.map((n) => `${n.numero}${doc && n.doc ? ` (${BILLING_DOC_LABEL[n.doc.tipo] ?? n.doc.tipo} ${n.doc.numero})` : ""}`).join(", ") || "—";
  const element = <>
    <input ref={input} type="file" accept=".xml,text/xml,application/xml" multiple hidden onChange={(e) => pick(e.target.files)} />
    {state && <Dialog open onOpenChange={(o) => !o && !busy && setState(null)}><DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-auto">
      <DialogHeader><DialogTitle>Importar CT-e</DialogTitle>
        <DialogDescription>Cada CT-e é ligado às notas fiscais pela chave de acesso que consta nele. Só o número do CT-e é preenchido; a nota e o frete não mudam.</DialogDescription></DialogHeader>
      {state.erros.length > 0 && <ul className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive-ink">{state.erros.map((e) => <li key={e}>{e}</li>)}</ul>}
      {plans.length > 0 && <div className="min-w-0 overflow-auto rounded-md border"><table className="table-erp w-full [&_th]:!whitespace-normal">
        <thead><tr><th>CT-e</th><th>Emissão</th><th className="text-right">Valor</th><th>Notas que serão preenchidas</th><th>Já tinham este CT-e</th><th>Com outro documento</th><th>Não cadastradas</th></tr></thead>
        <tbody>{plans.map((p) => <tr key={p.cte.chave}>
          <td className="font-mono font-semibold whitespace-nowrap" title={p.cte.emitente}>{p.cte.numero}{p.cte.serie ? ` / série ${p.cte.serie}` : ""}</td>
          <td>{p.cte.data_emissao ? fmtDate(p.cte.data_emissao + "T12:00") : "—"}</td>
          <td className="text-right">{p.cte.valor == null ? "—" : fmtBRL(p.cte.valor)}</td>
          <td className="!whitespace-normal font-mono">{p.cte.chaves_nfe.length ? nfs(targets(p)) : <span className="font-sans text-muted-foreground">CT-e sem chave de NF-e</span>}</td>
          <td className="!whitespace-normal font-mono text-muted-foreground">{nfs(p.ja)}</td>
          <td className={`!whitespace-normal font-mono ${p.conflitos.length && !substituir ? "text-warning-tint-foreground" : "text-muted-foreground"}`}>{substituir ? "—" : nfs(p.conflitos, true)}</td>
          <td className="!whitespace-normal font-mono text-muted-foreground">{p.ausentes.map(numeroDaChave).join(", ") || "—"}</td>
        </tr>)}</tbody>
      </table></div>}
      {conflitos > 0 && <label className="flex items-start gap-2 text-sm"><Checkbox className="mt-0.5" checked={substituir} onCheckedChange={(c) => setSubstituir(c === true)} />
        <span>Substituir o documento já informado em {conflitos} nota(s) pelo CT-e do arquivo. Sem marcar, essas notas ficam como estão.</span></label>}
      <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setState(null)}>{plans.length ? "Cancelar" : "Fechar"}</Button>
        {plans.length > 0 && <Button disabled={busy || !total} onClick={confirmar}>Preencher {total} nota(s)</Button>}</DialogFooter>
    </DialogContent></Dialog>}
  </>;
  return { allowed: canWrite || canFinance, busy, open: () => input.current?.click(), element };
}
