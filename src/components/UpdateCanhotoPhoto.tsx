import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { uploadOfficeFile } from "@/lib/office-delivery";
import { validateCanhotoPhoto, type CanhotoFile } from "@/lib/canhotos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function UpdateCanhotoPhoto({ canhoto }: { canhoto: CanhotoFile }) {
  const { canWrite, user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [reason, setReason] = useState("Foto rasurada");
  // Freeze what the operator reviewed; focus refetch must not rebase an open edit.
  const [reviewed, setReviewed] = useState({ id: canhoto.id, path: canhoto.path });
  useEffect(() => {
    if (!file) { setPreview(null); return; }
    const url = URL.createObjectURL(file); setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const save = useMutation({
    mutationFn: async () => {
      if (!user || !file) throw new Error("Selecione a nova foto");
      const invalid = validateCanhotoPhoto(file); if (invalid) throw new Error(invalid);
      const path = await uploadOfficeFile(file, user.id, `canhoto-${reviewed.id}`);
      const result = await supabase.rpc("atualizar_foto_canhoto", { _id: reviewed.id, _path: path, _anterior: reviewed.path, _motivo: reason.trim() });
      if (result.error) throw new Error(result.error.message);
    },
    onSuccess: async () => {
      toast.success(`Foto do canhoto da NF ${canhoto.numero} atualizada`);
      setOpen(false); setFile(null);
      await Promise.all(["canhotos-arquivo", "canhotos-urls", "canhotos-aprovados", "consulta-nota-extra", "romaneio-canhotos"].map(key => qc.invalidateQueries({ queryKey: [key] })));
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!canWrite) return null;
  return <>
    <Button size="sm" variant="outline" onClick={() => { setReviewed({ id: canhoto.id, path: canhoto.path }); setFile(null); setReason("Foto rasurada"); setOpen(true); }}><RefreshCw className="h-4 w-4" />Atualizar foto</Button>
    <Dialog open={open} onOpenChange={value => { if (!save.isPending) setOpen(value); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Atualizar foto — NF {canhoto.numero}</DialogTitle><DialogDescription>A foto anterior fica preservada no histórico. Esta atualização não altera a entrega nem os valores do financeiro.</DialogDescription></DialogHeader>
        <div className="space-y-2"><Label htmlFor="nova-foto-canhoto">Nova foto do canhoto</Label><Input id="nova-foto-canhoto" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" disabled={save.isPending} onChange={e => {
          const next = e.target.files?.[0]; setFile(null);
          if (!next) return; const invalid = validateCanhotoPhoto(next);
          if (invalid) { toast.error(invalid); e.target.value = ""; return; } setFile(next);
        }} /><p className="text-xs text-muted-foreground">Foto de até 15 MB.</p></div>
        {preview && <div className="aspect-[4/3] rounded-md border bg-muted"><img src={preview} width={640} height={480} alt="Prévia da nova foto do canhoto" className="h-full w-full object-contain" /></div>}
        <div className="space-y-2"><Label htmlFor="motivo-foto-canhoto">Motivo da atualização</Label><Input id="motivo-foto-canhoto" value={reason} disabled={save.isPending} onChange={e => setReason(e.target.value)} /></div>
        <DialogFooter><Button variant="outline" disabled={save.isPending} onClick={() => setOpen(false)}>Cancelar</Button><Button disabled={!file || reason.trim().length < 3 || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Salvando…" : "Salvar nova foto"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}