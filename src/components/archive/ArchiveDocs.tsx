import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Loader2, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { archiveFileUrl, docKey, docTypeLabel, removeArchiveFile, uploadArchiveFile, type DocType } from "@/lib/archive";
import { expiryStage, fmtDay, matchesExpiryFilter, supersededIds, todayISO } from "@/lib/expiry";
import { ExpiryBadge } from "./Expiry";
import { EXPIRY_FILTER_OPTIONS, Field, ListState, ListToolbar, PickField, TextField, errorText, type ListFilters, type Option } from "./fields";

export type DocTable = "frota_documentos" | "empresa_documentos" | "funcionario_documentos";
export type DocRow = {
  id: string; tipo: string; titulo: string; numero: string; orgao: string; emissao: string | null; validade: string | null;
  observacoes: string; arquivo_path: string | null; arquivo_nome: string | null; created_at: string;
  veiculo_id?: string; funcionario_id?: string;
};
/** Who a document belongs to. Company documents have no owner. */
export type DocOwner = { column: "veiculo_id" | "funcionario_id"; label: string; options: Option[]; fixedId?: string };

const AREA: Record<DocTable, "frota" | "rh"> = { frota_documentos: "frota", empresa_documentos: "rh", funcionario_documentos: "rh" };
// The three archives share the same columns; the generated types cannot express a table chosen at run time.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tbl = (table: DocTable) => supabase.from(table as "empresa_documentos") as any;

export function useArchiveDocs(table: DocTable, ownerColumn?: string, fixedId?: string) {
  return useQuery({
    queryKey: [AREA[table], table, fixedId ?? "todos"],
    queryFn: async (): Promise<DocRow[]> => {
      let q = tbl(table).select("*").order("created_at", { ascending: false }).limit(1000);
      if (ownerColumn && fixedId) q = q.eq(ownerColumn, fixedId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as DocRow[];
    },
  });
}

type Form = { id: string | null; renew: boolean; tipo: string; titulo: string; dono: string; numero: string; orgao: string; emissao: string; validade: string; observacoes: string; oldPath: string | null; oldNome: string | null };

export function ArchiveDocs({ table, types, owner, filters, onFilters, addLabel = "Novo documento" }: {
  table: DocTable; types: DocType[]; owner?: DocOwner; filters: ListFilters; onFilters: (patch: Partial<ListFilters>) => void; addLabel?: string;
}) {
  const area = AREA[table];
  const qc = useQueryClient();
  const { data: rows = [], isLoading, isError } = useArchiveDocs(table, owner?.column, owner?.fixedId);
  const [form, setForm] = useState<Form | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<DocRow | null>(null);
  const today = todayISO();

  const ownerOf = (r: DocRow) => (owner ? (r[owner.column] ?? "") : "empresa");
  const ownerLabel = (id: string) => owner?.options.find((o) => o.value === id)?.label ?? "—";
  const old = useMemo(() => supersededIds(rows, (r) => docKey(owner ? (r[owner.column] ?? "") : "empresa", r.tipo, r.titulo)), [rows, owner]);

  const shown = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return rows
      .filter((r) => !filters.dono || ownerOf(r) === filters.dono)
      .filter((r) => matchesExpiryFilter(expiryStage(r.validade, today), old.has(r.id), filters.sit))
      .filter((r) => !q || [docTypeLabel(types, r.tipo), r.titulo, r.numero, r.orgao, r.observacoes, owner ? ownerLabel(ownerOf(r)) : ""].some((v) => v.toLowerCase().includes(q)))
      .sort((a, b) => ownerLabel(ownerOf(a)).localeCompare(ownerLabel(ownerOf(b)), "pt-BR") || docTypeLabel(types, a.tipo).localeCompare(docTypeLabel(types, b.tipo), "pt-BR") || (b.validade ?? "").localeCompare(a.validade ?? ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, filters, old, today, types, owner]);

  const blank = (): Form => ({ id: null, renew: false, tipo: "", titulo: "", dono: owner?.fixedId ?? "", numero: "", orgao: "", emissao: "", validade: "", observacoes: "", oldPath: null, oldNome: null });
  const start = (f: Form) => { setFile(null); setForm(f); };
  const edit = (r: DocRow) => start({ id: r.id, renew: false, tipo: r.tipo, titulo: r.titulo, dono: ownerOf(r), numero: r.numero, orgao: r.orgao, emissao: r.emissao ?? "", validade: r.validade ?? "", observacoes: r.observacoes, oldPath: r.arquivo_path, oldNome: r.arquivo_nome });
  // A renewal is a new document of the same kind; the previous one stays in the archive as replaced.
  const renew = (r: DocRow) => start({ ...blank(), renew: true, tipo: r.tipo, titulo: r.titulo, dono: ownerOf(r), numero: r.numero, orgao: r.orgao });

  const invalid = !form ? "" : !form.tipo ? "Escolha o tipo do documento" : form.tipo === "outro" && !form.titulo.trim() ? "Descreva o documento" : owner && !form.dono ? `Escolha ${owner.label.toLowerCase()}` : form.emissao && form.validade && form.validade < form.emissao ? "A validade não pode ser anterior à emissão" : "";

  async function save() {
    if (!form) return;
    if (invalid) { toast.error(invalid); return; }
    setBusy(true);
    let up: { path: string; nome: string } | null = null;
    try {
      up = file ? await uploadArchiveFile(area, file) : null;
      const payload = {
        tipo: form.tipo, titulo: form.titulo.trim(), numero: form.numero.trim(), orgao: form.orgao.trim(), emissao: form.emissao || null, validade: form.validade || null,
        observacoes: form.observacoes.trim(), ...(owner ? { [owner.column]: form.dono } : {}), ...(up ? { arquivo_path: up.path, arquivo_nome: up.nome } : {}),
      };
      const { error } = form.id ? await tbl(table).update(payload).eq("id", form.id) : await tbl(table).insert(payload);
      if (error) throw error;
      if (form.id && up && form.oldPath) await removeArchiveFile(form.oldPath);
      toast.success(form.renew ? "Renovação registrada" : "Documento salvo");
      await qc.invalidateQueries({ queryKey: [area] });
      setForm(null);
    } catch (e) {
      if (up) await removeArchiveFile(up.path);
      toast.error(errorText(e, "Documento não salvo"));
    } finally { setBusy(false); }
  }

  async function remove(r: DocRow) {
    const { error } = await tbl(table).delete().eq("id", r.id);
    if (error) { toast.error(errorText(error, "Documento não excluído")); return; }
    await removeArchiveFile(r.arquivo_path);
    toast.success("Documento excluído");
    await qc.invalidateQueries({ queryKey: [area] });
  }

  async function open(r: DocRow) {
    if (!r.arquivo_path) return;
    try { window.open(await archiveFileUrl(r.arquivo_path, r.arquivo_nome), "_blank", "noopener"); } catch (e) { toast.error(errorText(e, "Não foi possível abrir o arquivo")); }
  }

  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));
  const showOwner = owner && !owner.fixedId;

  return (
    <div>
      <ListToolbar filters={filters} onFilters={onFilters} searchLabel="Buscar documento"
        selects={[...(showOwner ? [{ key: "dono" as const, label: owner.label, options: owner.options }] : []), { key: "sit" as const, label: "Situação", options: EXPIRY_FILTER_OPTIONS }]}>
        <Button size="sm" onClick={() => start(blank())}><Plus className="mr-1 h-4 w-4" />{addLabel}</Button>
      </ListToolbar>
      <ListState loading={isLoading} error={isError} empty={shown.length === 0} emptyText={rows.length === 0 ? "Nenhum documento arquivado ainda." : "Nenhum documento com esses filtros."} />
      {!isLoading && !isError && shown.length > 0 && (
        <div className="overflow-x-auto rounded-md border bg-card">
          <table className="table-erp w-full">
            <thead><tr>{showOwner && <th>{owner.label}</th>}<th>Documento</th><th>Número</th><th>Órgão emissor</th><th>Emissão</th><th>Validade</th><th>Situação</th><th>Arquivo</th><th className="text-right">Ações</th></tr></thead>
            <tbody>{shown.map((r) => (
              <tr key={r.id}>
                {showOwner && <td className="font-semibold">{ownerLabel(ownerOf(r))}</td>}
                <td title={r.observacoes || undefined}>{docTypeLabel(types, r.tipo)}{r.titulo ? <span className="text-muted-foreground"> · {r.titulo}</span> : null}</td>
                <td className="font-mono">{r.numero || "—"}</td>
                <td>{r.orgao || "—"}</td>
                <td className="font-mono">{fmtDay(r.emissao)}</td>
                <td className="font-mono">{fmtDay(r.validade)}</td>
                <td><ExpiryBadge validade={r.validade} superseded={old.has(r.id)} /></td>
                <td>{r.arquivo_path ? <Button size="sm" variant="outline" className="h-8" onClick={() => void open(r)} title={r.arquivo_nome ?? "Abrir arquivo"}><FileText className="mr-1 h-3.5 w-3.5" />Abrir</Button> : <span className="text-xs text-muted-foreground">Sem arquivo</span>}</td>
                <td className="text-right">
                  <Button size="sm" variant="ghost" className="h-8" onClick={() => renew(r)} title="Registrar a renovação deste documento"><RefreshCw className="mr-1 h-3.5 w-3.5" />Renovar</Button>
                  <Button size="icon" variant="ghost" className="h-8 w-9" onClick={() => edit(r)} aria-label={`Editar ${docTypeLabel(types, r.tipo)}`}><Pencil className="h-3.5 w-3.5" /></Button>
                  <Button size="icon" variant="ghost" className="h-8 w-9 text-destructive-ink" onClick={() => setDel(r)} aria-label={`Excluir ${docTypeLabel(types, r.tipo)}`}><Trash2 className="h-3.5 w-3.5" /></Button>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}

      {form && (
        <Dialog open onOpenChange={(o) => { if (!o && !busy) setForm(null); }}>
          <DialogContent className="max-h-[92vh] max-w-2xl overflow-auto">
            <DialogHeader>
              <DialogTitle>{form.renew ? "Renovar documento" : form.id ? "Editar documento" : addLabel}</DialogTitle>
              <DialogDescription>{form.renew ? "Informe a nova validade e anexe o novo arquivo. O documento anterior continua guardado como substituído." : "Com a validade preenchida, o sistema avisa 45, 30 e 15 dias antes do vencimento."}</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <PickField id="doc-tipo" label="Tipo de documento *" value={form.tipo} onChange={(v) => set({ tipo: v })} options={types} />
              {showOwner && <PickField id="doc-dono" label={`${owner.label} *`} value={form.dono} onChange={(v) => set({ dono: v })} options={owner.options} />}
              <TextField id="doc-titulo" label={form.tipo === "outro" ? "Descrição *" : "Descrição (opcional)"} value={form.titulo} onChange={(v) => set({ titulo: v })} className={showOwner ? "sm:col-span-2" : ""} />
              <TextField id="doc-numero" label="Número" value={form.numero} onChange={(v) => set({ numero: v })} />
              <TextField id="doc-orgao" label="Órgão emissor" value={form.orgao} onChange={(v) => set({ orgao: v })} />
              <TextField id="doc-emissao" label="Data de emissão" type="date" value={form.emissao} onChange={(v) => set({ emissao: v })} />
              <TextField id="doc-validade" label="Validade (deixe vazio se não vence)" type="date" value={form.validade} onChange={(v) => set({ validade: v })} />
              <Field id="doc-arquivo" label={form.oldNome ? `Arquivo (atual: ${form.oldNome})` : "Arquivo (PDF, foto ou outro, até 20 MB)"} className="sm:col-span-2">
                <Input id="doc-arquivo" type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </Field>
              <Field id="doc-obs" label="Observações" className="sm:col-span-2"><Textarea id="doc-obs" rows={2} value={form.observacoes} onChange={(e) => set({ observacoes: e.target.value })} /></Field>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setForm(null)} disabled={busy}>Cancelar</Button>
              <Button onClick={() => void save()} disabled={busy}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Salvar</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      <AlertDialog open={!!del} onOpenChange={(o) => { if (!o) setDel(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Excluir este documento?</AlertDialogTitle>
            <AlertDialogDescription>{del ? `${docTypeLabel(types, del.tipo)}${del.titulo ? ` · ${del.titulo}` : ""}` : ""} será removido do arquivo junto com o arquivo anexado. Esta ação não pode ser desfeita.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={() => { if (del) void remove(del); setDel(null); }}>Excluir</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
