import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { OC_TIPO_LABEL, validateOccurrenceEdit } from "@/lib/occurrence-rules";
import { fmtNum } from "@/lib/format";
import { unitLabel, type NFeItem } from "@/lib/xml-parser";

type Occurrence = Database["public"]["Tables"]["ocorrencias"]["Row"];

export function OccurrenceActions({ occurrence }: { occurrence: Occurrence }) {
  const { canWrite } = useAuth();
  const [mode, setMode] = useState<"editar" | "excluir" | null>(null);
  if (!canWrite || occurrence.excluida_em) return null;
  return <div className="flex items-center gap-1">
    <Button variant="ghost" size="icon" title="Editar ocorrência e produto" aria-label="Editar ocorrência e produto" onClick={() => setMode("editar")}><Pencil className="h-4 w-4" /></Button>
    <Button variant="ghost" size="icon" title="Excluir ocorrência" aria-label="Excluir ocorrência" onClick={() => setMode("excluir")}><Trash2 className="h-4 w-4" /></Button>
    {mode && <EditOccurrence occurrence={occurrence} excluir={mode === "excluir"} onClose={() => setMode(null)} />}
  </div>;
}

function EditOccurrence({ occurrence: o, excluir, onClose }: { occurrence: Occurrence; excluir: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ item: o.item_numero || "", quantidade: o.quantidade == null ? "" : String(o.quantidade), unidade: o.unidade || "", tipo: o.tipo, descricao: o.descricao, motivo: "", excluir });
  const { data: items = [], isPending, error } = useQuery({ queryKey: ["ocorrencia-produtos", o.nota_id], enabled: !excluir, queryFn: async () => {
    const result = await supabase.from("notas_fiscais").select("itens_xml").eq("id", o.nota_id).single();
    if (result.error) throw result.error;
    return (Array.isArray(result.data.itens_xml) ? result.data.itens_xml : []) as NFeItem[];
  }});
  const selected = items.find(item => item.numero === f.item);
  const save = useMutation({ mutationFn: async () => {
    validateOccurrenceEdit(f);
    const result = await supabase.rpc("editar_produto_ocorrencia", { _id: o.id, _item: f.item, _quantidade: Number(f.quantidade), _unidade: selected?.unidade || f.unidade, _tipo: f.tipo, _descricao: f.descricao, _motivo: f.motivo, _excluir: excluir });
    if (result.error) throw result.error;
  }, onSuccess: async () => {
    await Promise.all([qc.invalidateQueries({ queryKey: ["ocorrencias"] }), qc.invalidateQueries({ queryKey: ["ocorrencia-eventos", o.id] }), qc.invalidateQueries({ queryKey: ["historico"] })]);
    toast.success(excluir ? "Ocorrência excluída; histórico preservado" : "Ocorrência editada"); onClose();
  }, onError: (e: Error) => toast.error(e.message) });
  return <Dialog open onOpenChange={open => !open && !save.isPending && onClose()}><DialogContent className="max-w-lg max-h-[90vh] overflow-auto" onClick={e => e.stopPropagation()}>
    <DialogHeader><DialogTitle>{excluir ? "Excluir ocorrência" : "Editar ocorrência e produto"}</DialogTitle></DialogHeader>
    {excluir ? <p className="text-sm">{o.produto_descricao || o.descricao}<br />A ocorrência sairá da lista ativa. A nota fiscal, os anexos e o histórico serão mantidos.</p> : <div className="space-y-3">
      <Label>Produto da nota fiscal</Label>
      <Select value={f.item || "sem-produto"} onValueChange={value => { const item = items.find(i => i.numero === value); setF({ ...f, item: value === "sem-produto" ? "" : value, unidade: item?.unidade || "" }); }} disabled={isPending || !!error || save.isPending}>
        <SelectTrigger aria-label="Produto da nota fiscal" className="h-auto min-h-9 [&>span]:whitespace-normal [&>span]:text-left"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="sem-produto">Sem produto vinculado</SelectItem>{items.map(item => <SelectItem key={item.numero} value={item.numero}>{item.codigo} · {item.descricao}</SelectItem>)}</SelectContent>
      </Select>
      {error && <p role="alert" className="text-sm text-destructive-ink">Não foi possível carregar os produtos.</p>}
      {selected && <p className="text-xs text-muted-foreground">Quantidade na NF: {fmtNum(selected.quantidade)} {unitLabel(selected.unidade)}</p>}
      <div className="grid grid-cols-2 gap-3"><div className="space-y-1"><Label htmlFor={`qty-${o.id}`}>Quantidade afetada</Label><Input id={`qty-${o.id}`} type="number" min="0" step="any" value={f.quantidade} onChange={e => setF({ ...f, quantidade: e.target.value })} /></div><div className="space-y-1"><Label htmlFor={`unit-${o.id}`}>Unidade</Label><Input id={`unit-${o.id}`} disabled={!!f.item} value={selected ? unitLabel(selected.unidade) : f.unidade} onChange={e => setF({ ...f, unidade: e.target.value })} /></div></div>
      <Label>Tipo</Label><Select value={f.tipo} onValueChange={value => setF({ ...f, tipo: value as Occurrence["tipo"] })}><SelectTrigger aria-label="Tipo de ocorrência"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(OC_TIPO_LABEL).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent></Select>
      <Label htmlFor={`desc-${o.id}`}>Descrição</Label><Textarea id={`desc-${o.id}`} value={f.descricao} onChange={e => setF({ ...f, descricao: e.target.value })} />
    </div>}
    <div className="space-y-1"><Label htmlFor={`reason-${o.id}`}>{excluir ? "Motivo da exclusão" : "Motivo da alteração"}</Label><Textarea id={`reason-${o.id}`} value={f.motivo} onChange={e => setF({ ...f, motivo: e.target.value })} /></div>
    <DialogFooter><Button variant="outline" disabled={save.isPending} onClick={onClose}>Cancelar</Button><Button variant={excluir ? "destructive" : "default"} disabled={save.isPending || !f.motivo.trim() || (!excluir && (isPending || !!error))} onClick={() => save.mutate()}>{save.isPending ? "Salvando..." : excluir ? "Excluir ocorrência" : "Salvar alterações"}</Button></DialogFooter>
  </DialogContent></Dialog>;
}