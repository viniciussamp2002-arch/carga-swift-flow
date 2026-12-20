import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { openConsulta } from "@/lib/consulta-store";
import { suggestBillingDocument, BILLING_DOC_LABEL } from "@/lib/billing-doc";
import { sharedDocTargets, type DocLink } from "@/lib/transport-doc";
import { NOTA_STATUS_LABEL, fmtDate } from "@/lib/format";
import { toast } from "sonner";
import { Link2, X } from "lucide-react";

type Nota = { id: string; numero: string; cidade?: string | null; uf?: string | null; cnpj_emissor?: string | null; cnpj_destinatario?: string | null; grupo_importacao?: string | null };
const nfBtn = (id: string, numero: string) => <button type="button" className="font-mono underline decoration-dotted underline-offset-2 hover:text-primary" onClick={() => openConsulta({ kind: "nota", id })}>NF {numero}</button>;

/** One CT-e / NFS-e shared by several notes: same type + number is the same document, freight stays per note. */
export function TransportDocument({ nota, editable }: { nota: Nota; editable: boolean }) {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["transporte-doc", nota.id],
    queryFn: async () => {
      const cur = await supabase.from("documentos_cobranca_nota").select("nota_id,tipo,numero,documento_id").eq("nota_id", nota.id).maybeSingle();
      if (cur.error) throw cur.error;
      const linked = cur.data?.documento_id ? (await supabase.from("documentos_cobranca_nota").select("nota_id, nota:nota_id(id,numero)").eq("documento_id", cur.data.documento_id)).data ?? [] : [];
      let grupo: DocLink[] = [];
      if (nota.grupo_importacao) {
        const g = await supabase.from("notas_fiscais").select("id,numero").eq("grupo_importacao", nota.grupo_importacao).order("numero");
        const ids = (g.data ?? []).map((x) => x.id);
        const docs = ids.length ? (await supabase.from("documentos_cobranca_nota").select("nota_id,tipo,numero").in("nota_id", ids)).data ?? [] : [];
        grupo = (g.data ?? []).map((x) => { const d = docs.find((y) => y.nota_id === x.id); return { id: x.id, numero: x.numero, doc: d ? { tipo: d.tipo, numero: d.numero } : null }; });
      }
      return { atual: cur.data, linked: linked.map((l: any) => ({ id: l.nota?.id ?? l.nota_id, numero: l.nota?.numero ?? "?" })).sort((a: any, b: any) => a.numero.localeCompare(b.numero, "pt-BR", { numeric: true })), grupo };
    },
  });
  const atual = data?.atual; const linked = data?.linked ?? []; const grupo = data?.grupo ?? [];
  const [tipo, setTipo] = useState<string>(suggestBillingDocument(nota.cidade, nota.uf));
  const [numero, setNumero] = useState("");
  const [aplicarGrupo, setAplicarGrupo] = useState(true);
  const [busy, setBusy] = useState(false);
  const [vincular, setVincular] = useState(false);
  useEffect(() => { setTipo(atual?.tipo ?? suggestBillingDocument(nota.cidade, nota.uf)); setNumero(atual?.numero ?? ""); }, [atual?.tipo, atual?.numero, nota.id]);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["transporte-doc"] }); qc.invalidateQueries({ queryKey: ["consulta-nota-extra"] }); qc.invalidateQueries({ queryKey: ["docs-cobranca"] }); };
  const targets = sharedDocTargets(nota.id, grupo, aplicarGrupo);
  const outrosGrupo = grupo.filter((g) => g.id !== nota.id);

  async function save() {
    const num = numero.trim();
    if (!num) { toast.error("Informe o número do documento"); return; }
    setBusy(true);
    try {
      if (atual?.documento_id) {
        if (atual.tipo === tipo && atual.numero === num) { toast.info("Documento sem alterações"); return; }
        if (linked.length > 1 && !window.confirm(`A alteração afetará todas as ${linked.length} notas vinculadas a este documento:\n${linked.map((l) => `NF ${l.numero}`).join(", ")}\n\nContinuar?`)) return;
        const r = await supabase.rpc("corrigir_documento_transporte", { _documento: atual.documento_id, _tipo: tipo, _numero: num });
        if (r.error) throw new Error(r.error.message);
        toast.success(`Documento corrigido em ${r.data} nota(s)`);
      } else {
        const r = await supabase.rpc("vincular_documento_transporte", { _notas: targets.ids, _tipo: tipo, _numero: num, _substituir: false });
        if (r.error) throw new Error(r.error.message);
        toast.success(`${BILLING_DOC_LABEL[tipo]} nº ${num} vinculado a ${targets.ids.length} nota(s)`);
      }
      refresh();
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  }
  async function remover(id: string, num: string) {
    if (!window.confirm(`Remover o vínculo da NF ${num} com este documento?`)) return;
    const r = await supabase.rpc("desvincular_documento_transporte", { _nota: id });
    if (r.error) toast.error(r.error.message); else { toast.success("Vínculo removido"); refresh(); }
  }

  return <section className="border-t pt-3 mt-3"><h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">Documento de Transporte / Cobrança</h3>
    {editable ? <div className="flex flex-wrap gap-2 items-end">
      <select aria-label="Tipo de documento" className="h-9 border rounded px-2 bg-background" value={tipo} onChange={(e) => setTipo(e.target.value)}>
        {Object.entries(BILLING_DOC_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <Input aria-label="Número do documento" className="h-9 w-40" value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="Número" />
      <Button size="sm" disabled={busy} onClick={save}>{atual ? "Corrigir" : "Salvar"}</Button>
      {!atual && <span className="text-xs text-muted-foreground">Sugestão: {BILLING_DOC_LABEL[suggestBillingDocument(nota.cidade, nota.uf)]}</span>}
    </div> : <div className="text-sm"><span className="text-muted-foreground">{atual ? BILLING_DOC_LABEL[atual.tipo] ?? atual.tipo : "Documento"}: </span><b>{atual?.numero ?? "Não informado"}</b></div>}
    {editable && !atual && outrosGrupo.length > 0 && <div className="mt-2 rounded-md border p-2 text-sm">
      <label className="flex items-start gap-2"><Checkbox className="mt-0.5" checked={aplicarGrupo} onCheckedChange={(c) => setAplicarGrupo(c === true)} />
        <span>Aplicar a todas as notas importadas neste agrupamento ({targets.ids.length} nota(s) receberão o vínculo)</span></label>
      <div className="mt-1 flex flex-wrap gap-x-2 text-xs">{grupo.map((g) => <span key={g.id} className={targets.ids.includes(g.id) ? "" : "text-muted-foreground line-through"} title={g.doc ? `Já vinculada ao ${BILLING_DOC_LABEL[g.doc.tipo] ?? g.doc.tipo} nº ${g.doc.numero}: não será alterada` : undefined}>NF {g.numero}{g.doc ? ` (${g.doc.numero})` : ""}</span>)}</div>
    </div>}
    {atual && <div className="mt-2 text-sm">
      <div className="text-muted-foreground">Notas vinculadas a este documento ({linked.length}):</div>
      <ul className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">{linked.map((l) => <li key={l.id} className="inline-flex items-center gap-0.5">{l.id === nota.id ? <b className="font-mono">NF {l.numero}</b> : nfBtn(l.id, l.numero)}
        {editable && <button type="button" aria-label={`Remover vínculo da NF ${l.numero}`} title="Remover vínculo incorreto" className="text-muted-foreground hover:text-destructive-ink" onClick={() => remover(l.id, l.numero)}><X className="h-3 w-3" /></button>}</li>)}</ul>
      {editable && <Button size="sm" variant="outline" className="mt-2 h-8" onClick={() => setVincular(true)}><Link2 className="h-3.5 w-3.5 mr-1" />Vincular Outras Notas ao Mesmo Documento</Button>}
    </div>}
    {vincular && atual && <VincularDialog nota={nota} tipo={atual.tipo} numero={atual.numero} linkedIds={linked.map((l) => l.id)} onClose={(ok) => { setVincular(false); if (ok) refresh(); }} />}
  </section>;
}

function VincularDialog({ nota, tipo, numero, linkedIds, onClose }: { nota: Nota; tipo: string; numero: string; linkedIds: string[]; onClose: (ok: boolean) => void }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const { data: cand = [], isPending } = useQuery({
    queryKey: ["transporte-doc-candidatas", nota.id],
    queryFn: async () => {
      if (!nota.cnpj_emissor || !nota.cnpj_destinatario) return [];
      const r = await supabase.from("notas_fiscais").select("id,numero,data_emissao,cidade,uf,status,recebida").eq("cnpj_emissor", nota.cnpj_emissor).eq("cnpj_destinatario", nota.cnpj_destinatario).neq("id", nota.id).order("data_emissao", { ascending: false }).limit(300);
      if (r.error) throw r.error;
      const ids = (r.data ?? []).map((x) => x.id);
      const docs = ids.length ? (await supabase.from("documentos_cobranca_nota").select("nota_id,tipo,numero").in("nota_id", ids)).data ?? [] : [];
      return (r.data ?? []).filter((x) => !linkedIds.includes(x.id)).map((x) => ({ ...x, doc: docs.find((d) => d.nota_id === x.id) ?? null }));
    },
  });
  const comOutro = cand.filter((c) => sel.has(c.id) && c.doc);
  async function confirmar() {
    if (comOutro.length && !window.confirm(`${comOutro.length} nota(s) selecionada(s) já possuem outro documento e ele será substituído:\n${comOutro.map((c) => `NF ${c.numero} (${c.doc!.numero})`).join(", ")}\n\nAutoriza a substituição?`)) return;
    setBusy(true);
    const r = await supabase.rpc("vincular_documento_transporte", { _notas: [...sel], _tipo: tipo, _numero: numero, _substituir: comOutro.length > 0 });
    setBusy(false);
    if (r.error) toast.error(r.error.message); else { toast.success(`${sel.size} nota(s) vinculada(s) ao ${BILLING_DOC_LABEL[tipo]} nº ${numero}`); onClose(true); }
  }
  return <Dialog open onOpenChange={(o) => !o && onClose(false)}><DialogContent className="max-w-2xl max-h-[90vh] overflow-auto">
    <DialogHeader><DialogTitle>Vincular outras notas ao {BILLING_DOC_LABEL[tipo]} nº {numero}</DialogTitle>
      <DialogDescription>Notas do mesmo fornecedor e do mesmo CNPJ de destinatário. Marque somente as que realmente pertencem a este documento; nada é vinculado automaticamente.</DialogDescription></DialogHeader>
    <table className="table-erp"><thead><tr><th className="w-8" /><th>NF</th><th>Emissão</th><th>Cidade</th><th>Situação</th><th>Documento atual</th></tr></thead><tbody>
      {cand.map((c) => <tr key={c.id}><td><Checkbox aria-label={`Selecionar NF ${c.numero}`} checked={sel.has(c.id)} onCheckedChange={(v) => { const s = new Set(sel); if (v === true) s.add(c.id); else s.delete(c.id); setSel(s); }} /></td>
        <td className="font-mono">{c.numero}</td><td>{c.data_emissao ? fmtDate(c.data_emissao + "T12:00") : "—"}</td><td>{c.cidade}{c.uf ? `/${c.uf}` : ""}</td>
        <td>{c.recebida ? NOTA_STATUS_LABEL[c.status] ?? c.status : "Aguardando recebimento"}</td>
        <td className={c.doc ? "text-warning-tint-foreground font-medium" : "text-muted-foreground"}>{c.doc ? `${BILLING_DOC_LABEL[c.doc.tipo] ?? c.doc.tipo} nº ${c.doc.numero}` : "Sem documento"}</td></tr>)}
      {!cand.length && <tr><td colSpan={6} className="text-center text-muted-foreground py-6">{isPending ? "Carregando…" : "Nenhuma outra nota deste fornecedor para o mesmo CNPJ de destinatário."}</td></tr>}
    </tbody></table>
    <DialogFooter><Button variant="outline" onClick={() => onClose(false)}>Cancelar</Button><Button disabled={busy || !sel.size} onClick={confirmar}>Vincular {sel.size || ""} nota(s)</Button></DialogFooter>
  </DialogContent></Dialog>;
}
