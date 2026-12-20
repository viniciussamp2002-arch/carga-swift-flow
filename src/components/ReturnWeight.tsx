import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { parseNFeXml } from "@/lib/xml-parser";
import { fmtNum } from "@/lib/format";
import { toast } from "sonner";
import { Scale, Upload } from "lucide-react";

export type WeighableReturn = { id: string; controle: number; nota_origem_id: string | null; peso_devolvido: number | string | null; peso_origem: string | null };

/** Returned weight of a devolução: read from the return NF-e XML when it has a valid weight, typed by the office otherwise (origin recorded). Never estimated. */
export function ReturnWeightButton({ devolucao, className = "" }: { devolucao: WeighableReturn; className?: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [peso, setPeso] = useState("");
  const [origem, setOrigem] = useState<"xml" | "manual">("manual");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const has = devolucao.peso_devolvido !== null && devolucao.peso_devolvido !== undefined;

  async function lerXml(f: File) {
    const p = parseNFeXml(await f.text());
    if ("error" in p) { toast.error(p.error); return; }
    if (!(Number(p.peso) > 0)) { toast.warning("O XML não traz peso válido: informe o peso manualmente."); return; }
    setPeso(String(p.peso).replace(".", ",")); setOrigem("xml");
    toast.success(`Peso lido do XML da NF ${p.numero}: ${fmtNum(p.peso, 2)} kg`);
  }
  async function salvar(valor: number | null) {
    setBusy(true);
    const r = await supabase.rpc("registrar_peso_devolucao", { _devolucao: devolucao.id, _peso: valor as any, _origem: origem });
    setBusy(false);
    if (r.error) { toast.error(r.error.message); return; }
    const x = r.data as { recalculado: boolean; cobranca_fechada: boolean; desconta: boolean };
    if (x.cobranca_fechada) toast.warning("Peso registrado. O frete desta nota já foi conferido ou enviado para cobrança: o valor só muda por ajuste financeiro autorizado no Financeiro.", { duration: 10000 });
    else toast.success(valor === null ? "Peso removido" : x.recalculado ? "Peso registrado e frete recalculado com o peso líquido" : "Peso registrado (este fornecedor não desconta devolução no frete)");
    qc.invalidateQueries(); setOpen(false);
  }
  const valor = Number(peso.replace(/\./g, "").replace(",", "."));
  return <>
    <Button size="sm" variant={has ? "ghost" : "outline"} className={`h-7 text-xs ${className}`} disabled={!devolucao.nota_origem_id} title={devolucao.nota_origem_id ? undefined : "Vincule a nota de origem primeiro"}
      onClick={() => { setPeso(has ? String(devolucao.peso_devolvido).replace(".", ",") : ""); setOrigem((devolucao.peso_origem as "xml" | "manual") ?? "manual"); setOpen(true); }}>
      <Scale className="h-3.5 w-3.5 mr-1" />{has ? `${fmtNum(Number(devolucao.peso_devolvido), 2)} kg` : "Informar peso"}
    </Button>
    {open && <Dialog open onOpenChange={(o) => !o && !busy && setOpen(false)}><DialogContent className="max-w-md">
      <DialogHeader><DialogTitle>Peso devolvido — devolução D{devolucao.controle}</DialogTitle>
        <DialogDescription>O peso fiscal da nota de origem não é alterado. O peso devolvido só é usado para o peso líquido de cobrança, conforme a regra do fornecedor.</DialogDescription></DialogHeader>
      <input ref={fileRef} type="file" accept=".xml" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) lerXml(f); }} />
      <Button variant="outline" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4 mr-1" />Ler peso do XML da NF de devolução</Button>
      <div><Label className="text-[11px]">Peso devolvido (kg)</Label><Input inputMode="decimal" value={peso} onChange={(e) => { setPeso(e.target.value); setOrigem("manual"); }} placeholder="0,000" />
        <p className="mt-1 text-xs text-muted-foreground">Origem do peso: <b>{origem === "xml" ? "XML da nota de devolução" : "preenchimento manual"}</b></p></div>
      <DialogFooter>{has && <Button variant="ghost" className="text-destructive-ink mr-auto" disabled={busy} onClick={() => salvar(null)}>Remover peso</Button>}
        <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>Cancelar</Button>
        <Button disabled={busy || !peso.trim() || !Number.isFinite(valor) || valor < 0} onClick={() => salvar(valor)}>Salvar peso</Button></DialogFooter>
    </DialogContent></Dialog>}
  </>;
}
