import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { hojeTeresina } from "@/lib/deadline-rules";
import { moveBlockers } from "@/lib/romaneio";
import { toast } from "sonner";

type Rom = { id: string; numero: string; status: string; data?: string | null; observacoes?: string | null };
type Nota = { id: string; numero: string; romaneio_id?: string | null };

/** Create a romaneio without XML (optionally already holding billed notes) or edit number, date and observations of a billed one. */
export function RomaneioFormDialog({ romaneio, notas = [], onClose }: { romaneio?: Rom | null; notas?: Nota[]; onClose: (done: boolean) => void }) {
  const qc = useQueryClient();
  const [numero, setNumero] = useState(romaneio?.numero ?? "");
  const [data, setData] = useState(romaneio?.data ?? hojeTeresina());
  const [obs, setObs] = useState(romaneio?.observacoes ?? "");
  const [busy, setBusy] = useState(false);
  async function salvar() {
    setBusy(true);
    const dados = { numero: numero.trim(), data, observacoes: obs };
    const r = romaneio ? await supabase.rpc("romaneio_editar", { _id: romaneio.id, _dados: dados })
      : await supabase.rpc("romaneio_criar", { _dados: dados, _notas: notas.map((n) => n.id) });
    setBusy(false);
    if (r.error) return toast.error(r.error.message);
    toast.success(romaneio ? `Romaneio ${dados.numero} atualizado` : `Romaneio ${dados.numero} criado${notas.length ? ` com ${notas.length} nota(s)` : ""}`);
    qc.invalidateQueries(); onClose(true);
  }
  return <Dialog open onOpenChange={(o) => !o && !busy && onClose(false)}><DialogContent className="max-w-md">
    <DialogHeader><DialogTitle>{romaneio ? `Editar romaneio ${romaneio.numero}` : "Novo romaneio"}</DialogTitle>
      <DialogDescription>{romaneio ? "Altere o número, a data ou as observações. As notas do romaneio são organizadas na aba Faturamento."
        : notas.length ? `${notas.length} nota(s) selecionada(s) entram neste romaneio: NF ${notas.map((n) => n.numero).join(", ")}`
        : "O romaneio é criado vazio, sem precisar de XML. Depois coloque as notas pela aba Faturamento."}</DialogDescription></DialogHeader>
    <div className="grid gap-2 text-sm">
      <div><Label htmlFor="rom-numero">Número do romaneio *</Label><Input id="rom-numero" value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="Número usado pelo Rancheiro" /></div>
      <div><Label htmlFor="rom-data">Data</Label><Input id="rom-data" type="date" value={data ?? ""} onChange={(e) => setData(e.target.value)} /></div>
      <div><Label htmlFor="rom-obs">Observações</Label><Input id="rom-obs" value={obs ?? ""} onChange={(e) => setObs(e.target.value)} /></div>
    </div>
    <DialogFooter><Button variant="outline" disabled={busy} onClick={() => onClose(false)}>Cancelar</Button>
      <Button disabled={busy || !numero.trim()} onClick={salvar}>{busy ? "Salvando…" : romaneio ? "Salvar alterações" : "Criar romaneio"}</Button></DialogFooter>
  </DialogContent></Dialog>;
}

/** Move billed notes to another billed romaneio. Only the romaneio link changes. */
export function MoverNotasDialog({ notas, romaneios, onClose }: { notas: Nota[]; romaneios: Rom[]; onClose: (done: boolean) => void }) {
  const qc = useQueryClient();
  const destinos = romaneios.filter((r) => r.status === "faturado");
  const [destino, setDestino] = useState("");
  const [busy, setBusy] = useState(false);
  const bloqueios = destino ? moveBlockers(notas, romaneios, destino) : [];
  async function mover() {
    setBusy(true);
    const r = await supabase.rpc("romaneio_mover_notas", { _notas: notas.map((n) => n.id), _destino: destino });
    setBusy(false);
    if (r.error) return toast.error(r.error.message);
    toast.success(`${r.data} nota(s) movida(s) para o romaneio ${destinos.find((d) => d.id === destino)?.numero}`);
    qc.invalidateQueries(); onClose(true);
  }
  return <Dialog open onOpenChange={(o) => !o && !busy && onClose(false)}><DialogContent className="max-w-md">
    <DialogHeader><DialogTitle>Mover {notas.length} nota(s) para outro romaneio</DialogTitle>
      <DialogDescription>NF {notas.map((n) => n.numero).join(", ")}. Entregas, ocorrências e frete das notas não mudam.</DialogDescription></DialogHeader>
    <div className="text-sm"><Label htmlFor="rom-destino">Romaneio de destino</Label>
      <select id="rom-destino" className="h-9 w-full rounded-md border bg-background px-2" value={destino} onChange={(e) => setDestino(e.target.value)}>
        <option value="">{destinos.length ? "Selecione…" : "Nenhum romaneio aberto — crie um romaneio primeiro"}</option>
        {destinos.map((r) => <option key={r.id} value={r.id}>Romaneio {r.numero}</option>)}</select>
      {bloqueios.length > 0 && <ul className="mt-2 list-disc pl-5 text-xs text-destructive-ink">{bloqueios.map((b) => <li key={b}>{b}</li>)}</ul>}
    </div>
    <DialogFooter><Button variant="outline" disabled={busy} onClick={() => onClose(false)}>Cancelar</Button>
      <Button disabled={busy || !destino || bloqueios.length > 0} onClick={mover}>{busy ? "Movendo…" : "Mover notas"}</Button></DialogFooter>
  </DialogContent></Dialog>;
}
