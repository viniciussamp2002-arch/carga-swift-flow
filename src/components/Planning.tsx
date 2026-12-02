import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { ClipboardPen } from "lucide-react";
import { fmtKg, fmtNum } from "@/lib/format";
import { canPlanNotes, nextPlanNumber, planTotals, type PlanNote } from "@/lib/planning";

export type Planejamento = { id: string; numero: string; identificacao: string; observacoes: string; sequencia: string[]; created_at: string; created_by_nome: string | null; notas: PlanNote[] };
const NOTE_COLS = "id,numero,cliente,cnpj_destinatario,fornecedor,cnpj_emissor,cidade,uf,peso,volumes,status,carga_id,recebida,planejamento_id,romaneio_id,romaneio:romaneio_id(numero)";

/** Active plans with their reserved notes. Plans never own notes: the note row just points at its plan. */
export function usePlanejamentos(enabled = true) {
  return useQuery({
    queryKey: ["planejamentos"], enabled,
    queryFn: async (): Promise<Planejamento[]> => {
      const p = await supabase.from("planejamentos").select("*").eq("status", "ativo").order("numero");
      if (p.error) throw p.error;
      const notes: any[] = [];
      for (let from = 0; ; from += 1000) {
        const r = await supabase.from("notas_fiscais").select(NOTE_COLS).not("planejamento_id", "is", null).order("id").range(from, from + 999);
        if (r.error) throw r.error;
        notes.push(...(r.data ?? []));
        if ((r.data ?? []).length < 1000) break;
      }
      return (p.data ?? []).map((pl: any) => ({ ...pl, sequencia: Array.isArray(pl.sequencia) ? pl.sequencia.map(String) : [], notas: notes.filter((n) => n.planejamento_id === pl.id) }));
    },
  });
}

/** Runs planejar_notas; when a romaneio would be split, asks before fractioning it. */
export async function planejarNotas(planejamento: string | null, novo: { numero: string; identificacao: string; observacoes: string } | null, notas: string[], fracionar = false): Promise<string | null> {
  const r = await supabase.rpc("planejar_notas", { _planejamento: planejamento as any, _novo: novo as any, _notas: notas, _fracionar: fracionar });
  if (r.error) {
    if (r.error.message.startsWith("ROMANEIO_DIVIDIDO") && !fracionar) {
      if (!window.confirm(`${r.error.message.replace("ROMANEIO_DIVIDIDO: ", "")}\n\nDeseja fracionar o romaneio mesmo assim?`)) return null;
      return planejarNotas(planejamento, novo, notas, true);
    }
    throw new Error(r.error.message);
  }
  return r.data as string;
}

type Selectable = { id: string; status: string; carga_id?: string | null; recebida?: boolean | null };

/** Small "Planejar" button shown next to "Adicionar à carga" in Depósito, Agendamentos and Rancheiro. */
export function PlanejarButton({ notas, onDone, className = "" }: { notas: Selectable[]; onDone?: () => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const ok = canPlanNotes(notas);
  return <>
    <Button size="sm" variant="outline" className={`h-8 text-xs ${className}`} disabled={!ok} onClick={() => setOpen(true)}
      title={ok ? "Reservar em um planejamento preliminar, sem criar a carga oficial" : "Selecione apenas notas disponíveis, no depósito e sem carga"}>
      <ClipboardPen className="h-3.5 w-3.5 mr-1" />Planejar
    </Button>
    {open && <PlanejarDialog ids={notas.map((n) => n.id)} onClose={(done) => { setOpen(false); if (done) onDone?.(); }} />}
  </>;
}

export function PlanejarDialog({ ids, onClose }: { ids: string[]; onClose: (done: boolean) => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: planos = [], isSuccess } = usePlanejamentos();
  const [modo, setModo] = useState<"novo" | "existente">("novo");
  const [numero, setNumero] = useState("");
  const [ident, setIdent] = useState("");
  const [obs, setObs] = useState("");
  const [destino, setDestino] = useState("");
  useEffect(() => { if (isSuccess && !numero) setNumero(nextPlanNumber(planos.map((p) => p.numero))); }, [isSuccess]);
  const mut = useMutation({
    mutationFn: () => modo === "novo" ? planejarNotas(null, { numero, identificacao: ident, observacoes: obs }, ids) : planejarNotas(destino, null, ids),
    onSuccess: (id) => {
      if (!id) return;
      const n = modo === "novo" ? numero : planos.find((p) => p.id === destino)?.numero;
      toast.success(ids.length ? `${ids.length} nota(s) no planejamento ${n}` : `Planejamento ${n} criado`, { action: { label: "Ver planejamentos", onClick: () => navigate({ to: "/cargas", search: { aba: "planejamentos", p: id } }) } });
      qc.invalidateQueries(); onClose(true);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return <Dialog open onOpenChange={(o) => !o && onClose(false)}><DialogContent className="max-w-xl max-h-[90vh] overflow-auto">
    <DialogHeader><DialogTitle>Planejar{ids.length ? ` (${ids.length} nota(s))` : ""}</DialogTitle></DialogHeader>
    <div className="flex gap-1">
      <Button size="sm" variant={modo === "novo" ? "default" : "outline"} onClick={() => setModo("novo")}>Criar novo planejamento</Button>
      <Button size="sm" variant={modo === "existente" ? "default" : "outline"} disabled={!planos.length} onClick={() => setModo("existente")}>Adicionar a um planejamento existente</Button>
    </div>
    {modo === "novo" ? <div className="grid sm:grid-cols-2 gap-3">
      <div className="space-y-1"><Label className="text-[11px]">Número do planejamento</Label><Input value={numero} onChange={(e) => setNumero(e.target.value)} /></div>
      <div className="space-y-1"><Label className="text-[11px]">Identificação ou destino (opcional)</Label><Input value={ident} onChange={(e) => setIdent(e.target.value)} placeholder="Ex.: Rota Norte" /></div>
      <div className="space-y-1 sm:col-span-2"><Label className="text-[11px]">Observação (opcional)</Label><Input value={obs} onChange={(e) => setObs(e.target.value)} /></div>
      <p className="sm:col-span-2 text-xs text-muted-foreground">O planejamento é preliminar: não cria carga oficial e não exige motorista, veículo ou conferente.</p>
    </div> : <div className="space-y-1.5 max-h-80 overflow-auto">
      {planos.map((p) => { const t = planTotals(p.notas); return <label key={p.id} className={`flex gap-2 items-start rounded-md border p-2 text-sm cursor-pointer ${destino === p.id ? "border-primary bg-primary/5" : ""}`}>
        <input type="radio" name="plano" className="mt-1" checked={destino === p.id} onChange={() => setDestino(p.id)} />
        <span className="min-w-0"><b>Planejamento {p.numero}</b>{p.identificacao ? ` — ${p.identificacao}` : ""}
          <span className="block text-xs text-muted-foreground">{t.cidades.join(", ") || "Sem notas"}</span>
          <span className="block text-xs">{t.notas} nota(s) · {fmtKg(t.peso)} · {fmtNum(t.volumes)} vol.</span></span>
      </label>; })}
    </div>}
    <DialogFooter><Button variant="outline" onClick={() => onClose(false)}>Cancelar</Button>
      <Button disabled={mut.isPending || (modo === "novo" ? !numero.trim() : !destino)} onClick={() => mut.mutate()}>{modo === "novo" ? "Criar planejamento" : "Adicionar"}</Button></DialogFooter>
  </DialogContent></Dialog>;
}
