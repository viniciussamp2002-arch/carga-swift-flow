import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2, Undo2, Map as MapIcon } from "lucide-react";
import { canReturnNote } from "@/lib/load-delivery-progress";
import { loadMapRows, type MapLines } from "@/lib/load-map";
import { loadMapPdf } from "@/lib/load-map-pdf";
import { downloadBlob } from "@/lib/occurrence-pdf";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { canEditOutboundLoad, canRemoveOutboundNotes } from "@/lib/load-lifecycle";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function EditarCargaButton({ carga }: { carga: any }) {
  const { canWrite } = useAuth();
  const [open, setOpen] = useState(false);
  if (!canWrite || !canEditOutboundLoad(carga)) return null;
  return <>
    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setOpen(true)}><Pencil className="h-3.5 w-3.5 mr-1" />Editar</Button>
    {open && <EditarCargaDialog carga={carga} onClose={() => setOpen(false)} />}
  </>;
}

/** Edit dialog on its own, so a row menu can open it without rendering a button per row. */
export function EditarCargaDialog({ carga, onClose }: { carga: any; onClose: () => void }) {
  const qc = useQueryClient();
  const open = true;
  const setOpen = (value: boolean) => { if (!value) onClose(); };
  const [motorista, setMotorista] = useState<string>(carga.motorista_id ?? "");
  const [veiculo, setVeiculo] = useState<string>(carga.veiculo_id ?? "");
  const [data, setData] = useState<string>(carga.data_prevista_saida ?? "");
  const [obs, setObs] = useState<string>(carga.observacoes ?? "");
  const [conferente, setConferente] = useState<string>(carga.conferente ?? "");
  const [placa, setPlaca] = useState<string>(carga.placa ?? "");
  const { data: motoristas = [], isPending: loadingMotoristas } = useQuery({
    queryKey: ["edicao-carga-motoristas"], enabled: open,
    queryFn: async () => (await supabase.from("motoristas").select("id,nome,situacao").eq("ativo", true).order("nome")).data ?? [],
  });
  const { data: veiculos = [], isPending: loadingVeiculos } = useQuery({
    queryKey: ["edicao-carga-veiculos"], enabled: open,
    queryFn: async () => (await supabase.from("veiculos").select("id,placa,modelo,situacao").neq("situacao", "inativo").order("placa")).data ?? [],
  });
  const mutation = useMutation({
    mutationFn: async () => {
      const result = await supabase.rpc("editar_carga_saida", {
        _id: carga.id, _motorista: motorista, _veiculo: veiculo,
        _data: (data || null) as any, _obs: obs,
      });
      if (result.error) throw result.error;
      const extra = await supabase.rpc("salvar_mapa_carga", { _id: carga.id, _dados: { modo: carga.mapa_modo ?? "individual", layout: carga.mapa_layout ?? [], conferente, placa } as any });
      if (extra.error) throw extra.error;
    },
    onSuccess: () => {
      toast.success(`Carga #${carga.numero} atualizada`);
      setOpen(false);
      qc.invalidateQueries();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const loading = loadingMotoristas || loadingVeiculos;
  return (
    <Dialog open={open} onOpenChange={(value) => { if (!mutation.isPending) setOpen(value); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Editar carga #{carga.numero}</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          {carga.status === "em_rota" && <p className="rounded-md border border-warning/50 bg-warning/15 p-2">A carga está em rota. A edição não altera as entregas nem libera suas notas.</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label>Motorista</Label>
              <Select value={motorista} onValueChange={setMotorista} disabled={loading || mutation.isPending}>
                <SelectTrigger aria-label="Motorista da carga"><SelectValue placeholder="Selecione..." /></SelectTrigger>
                <SelectContent>{motoristas.map((item: any) => <SelectItem key={item.id} value={item.id}>{item.nome}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label>Veículo / placa</Label>
              <Select value={veiculo} onValueChange={setVeiculo} disabled={loading || mutation.isPending}>
                <SelectTrigger aria-label="Veículo da carga"><SelectValue placeholder="Selecione..." /></SelectTrigger>
                <SelectContent>{veiculos.map((item: any) => <SelectItem key={item.id} value={item.id}>{item.placa} • {item.modelo}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor={`placa-carga-${carga.id}`}>Placa (se diferente do veículo)</Label><Input id={`placa-carga-${carga.id}`} value={placa} onChange={(e) => setPlaca(e.target.value.toUpperCase())} disabled={mutation.isPending} /></div>
            <div className="space-y-1"><Label htmlFor={`conf-carga-${carga.id}`}>Conferente</Label><Input id={`conf-carga-${carga.id}`} value={conferente} onChange={(e) => setConferente(e.target.value)} disabled={mutation.isPending} /></div>
          </div>
          <div className="space-y-1"><Label htmlFor={`data-carga-${carga.id}`}>Data prevista</Label><Input id={`data-carga-${carga.id}`} type="date" value={data} onChange={(event) => setData(event.target.value)} disabled={mutation.isPending} /></div>
          <div className="space-y-1"><Label htmlFor={`obs-carga-${carga.id}`}>Observações</Label><Textarea id={`obs-carga-${carga.id}`} value={obs} onChange={(event) => setObs(event.target.value)} disabled={mutation.isPending} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => setOpen(false)} disabled={mutation.isPending}>Cancelar</Button><Button disabled={!motorista || !veiculo || mutation.isPending} onClick={() => mutation.mutate()}>{mutation.isPending ? "Salvando..." : "Salvar alterações"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Note that went out and came back undelivered: recorded on the load as "Retorno" and released for a new delivery. */
export function RetornoNotaButton({ carga, nota }: { carga: any; nota: any }) {
  const { canWrite } = useAuth();
  const [open, setOpen] = useState(false);
  if (!canWrite || !canReturnNote(carga, nota)) return null;
  return <>
    <Button size="sm" variant="outline" className="h-7 text-xs" aria-label={`Registrar retorno da NF ${nota.numero}`} onClick={() => setOpen(true)}><Undo2 className="h-3.5 w-3.5 mr-1" />Retorno</Button>
    {open && <RetornoNotaDialog carga={carga} nota={nota} onClose={() => setOpen(false)} />}
  </>;
}

/** Return confirmation on its own, so menus and the quick delivery screen can open it without a row button. */
export function RetornoNotaDialog({ carga, nota, onClose, onDone }: { carga: any; nota: any; onClose: () => void; onDone?: () => void }) {
  const qc = useQueryClient();
  const [motivo, setMotivo] = useState("");
  const mutation = useMutation({
    mutationFn: async () => {
      const result = await supabase.rpc("retornar_nota_carga", { _carga: carga.id, _nota: nota.id, _motivo: motivo });
      if (result.error) throw result.error;
      return result.data as { finalizada?: boolean } | null;
    },
    onSuccess: (data) => {
      toast.success(`NF ${nota.numero} marcada como retorno e disponível para nova entrega${data?.finalizada ? `; carga #${carga.numero} finalizada` : ""}`);
      qc.invalidateQueries();
      onDone?.();
      onClose();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  return (
    <AlertDialog open onOpenChange={(value) => { if (!value && !mutation.isPending) onClose(); }}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Registrar retorno da NF {nota.numero}?</AlertDialogTitle><AlertDialogDescription>A mercadoria voltou sem ser entregue. Na carga #{carga.numero} a nota fica como Retorno, e ela volta a ficar disponível para uma nova entrega (em Agendamentos, se o cliente exige agendamento, ou no Depósito). Se as outras notas já tiveram baixa, a carga é finalizada.</AlertDialogDescription></AlertDialogHeader>
        <div className="space-y-1"><Label htmlFor={`motivo-retorno-${nota.id}`}>Motivo (opcional)</Label><Textarea id={`motivo-retorno-${nota.id}`} value={motivo} onChange={(event) => setMotivo(event.target.value)} placeholder="Ex.: agendamento expirou" disabled={mutation.isPending} /></div>
        <AlertDialogFooter><AlertDialogCancel disabled={mutation.isPending}>Voltar</AlertDialogCancel><Button disabled={mutation.isPending} onClick={() => mutation.mutate()}>{mutation.isPending ? "Registrando..." : "Confirmar retorno"}</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function RemoverNotaCargaButton({ carga, nota }: { carga: any; nota: any }) {
  const { canWrite } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [motivo, setMotivo] = useState("");
  const mutation = useMutation({
    mutationFn: async () => {
      const result = await supabase.rpc("remover_notas_carga_saida", { _carga: carga.id, _notas: [nota.id], _motivo: motivo });
      if (result.error) throw result.error;
      return result.data;
    },
    onSuccess: () => {
      toast.success(`NF ${nota.numero} devolvida ao Depósito`);
      setOpen(false);
      setMotivo("");
      qc.invalidateQueries();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  if (!canWrite || !canRemoveOutboundNotes(carga) || !["separacao", "carregamento"].includes(nota.status)) return null;
  return <>
    <Button size="sm" variant="outline" className="h-7 text-xs text-destructive-ink" onClick={() => setOpen(true)}><Trash2 className="h-3.5 w-3.5 mr-1" />Remover</Button>
    <AlertDialog open={open} onOpenChange={(value) => { if (!mutation.isPending) setOpen(value); }}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Remover NF {nota.numero} da carga #{carga.numero}?</AlertDialogTitle><AlertDialogDescription>A nota voltará ao Depósito como disponível. Recebimento, agendamento, observações e histórico serão preservados.</AlertDialogDescription></AlertDialogHeader>
        <div className="space-y-1"><Label htmlFor={`motivo-remover-${nota.id}`}>Motivo</Label><Textarea id={`motivo-remover-${nota.id}`} value={motivo} onChange={(event) => setMotivo(event.target.value)} placeholder="Ex.: nota não sairá nesta viagem" disabled={mutation.isPending} /></div>
        <AlertDialogFooter><AlertDialogCancel disabled={mutation.isPending}>Voltar</AlertDialogCancel><Button variant="destructive" disabled={!motivo.trim() || mutation.isPending} onClick={() => mutation.mutate()}>{mutation.isPending ? "Removendo..." : "Remover e liberar nota"}</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}

/** Prints the A4 loading map; never changes the load status. */
export function MapaCarregamentoButton({ carga, notas }: { carga: any; notas: any[] }) {
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<MapLines>("20");
  const [busy, setBusy] = useState(false);
  async function print() {
    setBusy(true);
    try {
      const d = carga.data_prevista_saida ? String(carga.data_prevista_saida).split("-").reverse().join("/") : "";
      const blob = await loadMapPdf({ carga: String(carga.numero), motorista: carga.motoristas?.nome ?? "", placa: carga.veiculos?.placa ?? "", data: d }, loadMapRows(notas), lines);
      downloadBlob(blob, `mapa-carregamento-${carga.numero}.pdf`); setOpen(false);
    } finally { setBusy(false); }
  }
  return <>
    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setOpen(true)}><MapIcon className="h-3.5 w-3.5 mr-1" />Imprimir Mapa</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Mapa de carregamento — carga #{carga.numero}</DialogTitle></DialogHeader>
        <Label>Linhas por página</Label>
        <Select value={lines} onValueChange={(v) => setLines(v as MapLines)}>
          <SelectTrigger aria-label="Linhas por página"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="10">10 linhas</SelectItem><SelectItem value="15">15 linhas</SelectItem><SelectItem value="20">20 linhas</SelectItem><SelectItem value="auto">Automático</SelectItem></SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">Uma linha por cidade de destino. O frete não aparece no mapa e a carga não é colocada em rota.</p>
        <DialogFooter><Button disabled={busy || !notas.length} onClick={print}>Gerar mapa</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
