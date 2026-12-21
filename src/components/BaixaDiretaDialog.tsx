import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { CheckCircle2, Crop, Trash2, Upload } from "lucide-react";
import { PhotoAdjust } from "@/components/PhotoAdjust";
import { useAuth } from "@/hooks/useAuth";
import { deliverFromOffice, officeDeliveryReady } from "@/lib/office-delivery";
import { canOfficeDeliverNote } from "@/lib/load-lifecycle";
import { UnloadReceiptDialog } from "@/components/UnloadReceiptDialog";
import { RecusaDialog } from "@/components/Refusal";

const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza" }).format(new Date());

export function BaixaDiretaDialog({ nota, open, onClose, userId }: { nota: any; open: boolean; onClose: () => void; userId: string }) {
  const qc = useQueryClient();
  const [data, setData] = useState(hoje());
  const [motorista, setMotorista] = useState("");
  const [veiculo, setVeiculo] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [obs, setObs] = useState("");
  const [busy, setBusy] = useState(false);
  const [recibo, setRecibo] = useState(false);
  const [etapaRecibo, setEtapaRecibo] = useState(false);
  const [recusa, setRecusa] = useState(false);
  const [ajuste, setAjuste] = useState(false);
  const [sobre, setSobre] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const escolher = (f: File | null | undefined) => {
    if (!f) return;
    if (!/^(image\/|application\/pdf)/.test(f.type)) { toast.error("Envie foto ou PDF"); return; }
    if (f.size > 15 * 1024 * 1024) { toast.error("Arquivo acima de 15 MB"); return; }
    setFile(f);
  };
  const soltar = (e: DragEvent) => { e.preventDefault(); setSobre(false); if (!busy) escolher(e.dataTransfer.files[0]); };
  useEffect(() => { if (open) { setData(hoje()); setMotorista(""); setVeiculo(""); setFile(null); setObs(""); setRecibo(false); setEtapaRecibo(false); setRecusa(false); setAjuste(false); setSobre(false); } }, [open, nota?.id]);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const { data: mots = [] } = useQuery({ queryKey: ["baixa-motoristas"], enabled: open, queryFn: async () => (await supabase.from("motoristas").select("id,nome,ativo").eq("ativo", true).order("nome")).data ?? [] });
  const { data: veics = [] } = useQuery({ queryKey: ["baixa-veiculos"], enabled: open, queryFn: async () => (await supabase.from("veiculos").select("id,placa,modelo,motorista_id").order("placa")).data ?? [] });
  const cargaId: string | null = nota?.carga_id ?? null;
  const { data: carga } = useQuery({
    queryKey: ["baixa-carga", cargaId], enabled: open && !!cargaId,
    queryFn: async () => {
      if (!cargaId) return null;
      const { data: c, error } = await supabase.from("cargas").select("id,numero,motorista_id,veiculo_id,placa,motoristas:motorista_id(nome),veiculos:veiculo_id(placa,modelo)").eq("id", cargaId).maybeSingle();
      if (error) throw error;
      return c as any;
    },
  });
  // Preserve load resources when present; all three supplementary fields are optional.
  const motCarga = !!carga?.motorista_id;
  const veicCarga = !!carga?.veiculo_id;
  const carregandoCarga = !!cargaId && !carga;
  const ok = officeDeliveryReady({ data, busy, carregandoCarga });

  const confirmar = async () => {
    if (!ok) return;
    setBusy(true);
    try {
      await deliverFromOffice({
        notaId: nota.id, data, userId, file, obs,
        ...(!motCarga && motorista ? { motorista } : {}),
        ...(!veicCarga && veiculo ? { veiculo } : {}),
      });
      toast.success(`NF ${nota.numero} entregue — enviada para Notas Entregues`);
      qc.invalidateQueries();
      if (recibo) setEtapaRecibo(true); else onClose();
    } catch (e: any) { toast.error(e.message ?? "Erro na baixa"); } finally { setBusy(false); }
  };

  // The delivery is already saved at this point; the receipt is a separate record linked to the same note.
  if (etapaRecibo) return <UnloadReceiptDialog userId={userId} preNotes={[{ id: nota.id, numero: String(nota.numero), cliente: nota.cliente, fornecedor: nota.fornecedor, cnpj_emissor: nota.cnpj_emissor, cidade: nota.cidade, uf: nota.uf }]} onClose={onClose} />;

  // The client did not keep the goods: same note, but the refusal flow instead of a delivery.
  if (recusa) return <RecusaDialog nota={nota} cargaNumero={carga?.numero} onClose={onClose} />;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[95vh] overflow-y-auto" onDragOver={(e) => { if (!ajuste) { e.preventDefault(); setSobre(true); } }} onDragLeave={() => setSobre(false)} onDrop={(e) => { if (!ajuste) soltar(e); }}>
        <DialogHeader><DialogTitle>{ajuste ? `Ajustar foto — NF ${nota?.numero}` : "Dar baixa de entrega"}</DialogTitle></DialogHeader>
        {/* Only the picture changes here; the delivery form keeps what was typed. */}
        {ajuste && file && <PhotoAdjust file={file} retakeLabel="Trocar foto"
          onUse={(blob) => { setFile(blob instanceof File ? blob : new File([blob], `canhoto-NF-${nota?.numero}.jpg`, { type: "image/jpeg" })); setAjuste(false); }}
          onRetake={() => { setAjuste(false); setFile(null); picker.current?.click(); }} onCancel={() => setAjuste(false)} />}
        <div className={ajuste ? "hidden" : "grid gap-3 text-sm"}>
          <div className="grid grid-cols-3 gap-2 rounded-md border bg-muted/40 p-2">
            <div><div className="text-xs text-muted-foreground">NF</div><b className="font-mono">{nota?.numero}</b></div>
            <div><div className="text-xs text-muted-foreground">Cliente</div><b>{nota?.cliente}</b></div>
            <div><div className="text-xs text-muted-foreground">Fornecedor</div><b>{nota?.fornecedor}</b></div>
          </div>
          {cargaId && (
            <div className="grid grid-cols-3 gap-2 rounded-md border bg-muted/40 p-2">
              <div><div className="text-xs text-muted-foreground">Carga</div><b>{carga?.numero ? `#${carga.numero}` : "…"}</b></div>
              <div><div className="text-xs text-muted-foreground">Motorista</div><b>{carga?.motoristas?.nome ?? "Não informado"}</b></div>
              <div><div className="text-xs text-muted-foreground">Placa</div><b>{carga?.veiculos?.placa ?? (carga?.placa || "Não informada")}</b></div>
            </div>
          )}
          <div><Label>Data efetiva da entrega *</Label><Input type="date" max={hoje()} value={data} onChange={(e) => setData(e.target.value)} /></div>
          {!motCarga && !carregandoCarga && <div><Label>Motorista (opcional)</Label>
            <Select value={motorista} onValueChange={(v) => { setMotorista(v); const vc = (veics as any[]).find((x) => x.motorista_id === v); if (vc && !veiculo) setVeiculo(vc.id); }}>
              <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>{(mots as any[]).map((m) => <SelectItem key={m.id} value={m.id}>{m.nome}</SelectItem>)}</SelectContent>
            </Select></div>}
          {!cargaId && <div><Label>Placa do veículo (opcional)</Label>
            <Select value={veiculo} onValueChange={setVeiculo}>
              <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>{(veics as any[]).map((v) => <SelectItem key={v.id} value={v.id}>{v.placa} — {v.modelo}</SelectItem>)}</SelectContent>
            </Select></div>}
          <div><Label htmlFor="baixa-canhoto">Canhoto assinado (foto ou PDF, opcional)</Label>
            <input id="baixa-canhoto" ref={picker} type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => { escolher(e.target.files?.[0]); e.target.value = ""; }} />
            {!file && <button type="button" data-testid="baixa-soltar" onClick={() => picker.current?.click()} className={`flex w-full flex-col items-center gap-1 rounded-md border-2 border-dashed p-4 text-center text-muted-foreground hover:bg-muted/60 ${sobre ? "border-primary bg-muted" : "border-border"}`}>
              <Upload className="h-5 w-5" /><span>Arraste a foto para cá ou toque para escolher</span></button>}
            {preview && file && <div className={`rounded-md border p-2 ${sobre ? "border-primary bg-muted" : ""}`}>
              {file.type === "application/pdf"
                ? <a className="text-primary underline" href={preview} target="_blank" rel="noreferrer">Visualizar PDF anexado</a>
                : <img src={preview} alt="Prévia do canhoto" className="mx-auto max-h-56 rounded object-contain" />}
              <div className="mt-2 flex flex-wrap gap-2">
                {file.type.startsWith("image/") && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setAjuste(true)}><Crop className="h-4 w-4" />Girar ou recortar</Button>}
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => picker.current?.click()}><Upload className="h-4 w-4" />Trocar</Button>
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setFile(null)}><Trash2 className="h-4 w-4" />Remover</Button>
              </div>
            </div>}
          </div>
          <div><Label>Observação</Label><Textarea rows={2} value={obs} onChange={(e) => setObs(e.target.value)} /></div>
          <label className="flex items-center gap-2 rounded-md border bg-card p-2"><input type="checkbox" className="h-4 w-4" checked={recibo} onChange={(e) => setRecibo(e.target.checked)} />Esta entrega possui recibo de descarga no cliente</label>
        </div>
        {!ajuste && <DialogFooter>
          {cargaId && nota?.status === "em_rota" && <Button variant="outline" className="sm:mr-auto text-destructive-ink" disabled={busy} onClick={() => setRecusa(true)}>Cliente recusou</Button>}
          <Button variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button>
          <Button disabled={!ok} onClick={confirmar}>{busy ? "Registrando…" : recibo ? "Confirmar baixa e lançar recibo" : "Confirmar baixa de entrega"}</Button>
        </DialogFooter>}
      </DialogContent>
    </Dialog>
  );
}

/** Office delivery button for a single note row (e.g. inside a dispatched load): same dialog and RPC as everywhere else. Hidden while the note cannot be delivered. */
export function BaixaEntregaButton({ nota }: { nota: any }) {
  const { canWrite, user } = useAuth();
  const [open, setOpen] = useState(false);
  if (!canWrite || !user || !nota || !canOfficeDeliverNote(nota)) return null;
  return <>
    <Button size="sm" variant="outline" className="h-7 text-xs" aria-label={`Dar baixa de entrega da NF ${nota.numero}`} onClick={() => setOpen(true)}><CheckCircle2 className="h-3.5 w-3.5 mr-1" />Dar baixa</Button>
    {open && <BaixaDiretaDialog nota={nota} open userId={user.id} onClose={() => setOpen(false)} />}
  </>;
}
