import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { CheckCircle2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { officeDeliveryReady } from "@/lib/office-delivery";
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
  useEffect(() => { if (open) { setData(hoje()); setMotorista(""); setVeiculo(""); setFile(null); setObs(""); setRecibo(false); setEtapaRecibo(false); setRecusa(false); } }, [open, nota?.id]);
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
    if (file && !/^(image\/|application\/pdf)/.test(file.type)) return toast.error("Envie foto ou PDF do canhoto");
    if (file && file.size > 15 * 1024 * 1024) return toast.error("Arquivo acima de 15 MB");
    setBusy(true);
    try {
      let path: string | undefined;
      if (file) {
        const ext = (file.name.split(".").pop() || (file.type === "application/pdf" ? "pdf" : "jpg")).toLowerCase();
        path = `escritorio/${userId}/${nota.id}-${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage.from("comprovantes").upload(path, file, { contentType: file.type, upsert: false });
        if (up.error) throw new Error("Falha ao enviar o canhoto; baixa não concluída");
      }
      const { error } = await supabase.rpc("baixa_direta_entrega", {
        _nota: nota.id, _data: data, _obs: obs.trim(),
        ...(path ? { _path: path } : {}),
        ...(!motCarga && motorista ? { _motorista: motorista } : {}),
        ...(!veicCarga && veiculo ? { _veiculo: veiculo } : {}),
      });
      if (error) throw error;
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
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Dar baixa de entrega</DialogTitle></DialogHeader>
        <div className="grid gap-3 text-sm">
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
          <div><Label>Canhoto assinado (foto ou PDF, opcional)</Label><Input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
          {preview && file && (file.type === "application/pdf"
            ? <a className="text-primary underline" href={preview} target="_blank" rel="noreferrer">Visualizar PDF anexado</a>
            : <img src={preview} alt="Prévia do canhoto" className="max-h-56 rounded border object-contain" />)}
          <div><Label>Observação</Label><Textarea rows={2} value={obs} onChange={(e) => setObs(e.target.value)} /></div>
          <label className="flex items-center gap-2 rounded-md border bg-card p-2"><input type="checkbox" className="h-4 w-4" checked={recibo} onChange={(e) => setRecibo(e.target.checked)} />Esta entrega possui recibo de descarga no cliente</label>
        </div>
        <DialogFooter>
          {cargaId && nota?.status === "em_rota" && <Button variant="outline" className="sm:mr-auto text-destructive" disabled={busy} onClick={() => setRecusa(true)}>Cliente recusou</Button>}
          <Button variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button>
          <Button disabled={!ok} onClick={confirmar}>{busy ? "Registrando…" : recibo ? "Confirmar baixa e lançar recibo" : "Confirmar baixa de entrega"}</Button>
        </DialogFooter>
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
