import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileUp } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { espelhoProblem, parseEspelho, planEspelho, type EspelhoEntry, type EspelhoNote } from "@/lib/espelho";
import { pdfText } from "@/lib/espelho-pdf";
import { fmtBRL } from "@/lib/format";

type Result = {
  arquivos: number; lidas: number;
  frete: { numero: string; de: number; para: number }[]; dff: number;
  semCalculo: EspelhoEntry[]; bloqueadas: EspelhoEntry[]; naoEncontradas: EspelhoEntry[]; erros: string[];
};
const nfs = (list: EspelhoEntry[]) => list.map((e) => e.nf).join(", ");

/** Reads one or more Piracanjuba espelhos (PDF), fills each note's DFF and corrects the freight that differs; the result is shown afterwards. */
export function EspelhoImportButton({ notes }: { notes: EspelhoNote[] }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  async function run(files: File[]) {
    if (!files.length) return;
    setBusy(true);
    const erros: string[] = [];
    const entries: EspelhoEntry[] = [];
    let arquivos = 0;
    for (const file of files) {
      try {
        const parsed = parseEspelho(await pdfText(file));
        const problem = espelhoProblem(parsed);
        if (problem) { erros.push(`${file.name}: ${problem}`); continue; }
        arquivos++; entries.push(...parsed.entries);
      } catch { erros.push(`${file.name}: não foi possível ler o arquivo`); }
    }
    const plan = planEspelho(entries, notes);
    let dff = 0;
    if (plan.dff.length) {
      const r = await supabase.from("notas_dff").upsert(plan.dff.map((d) => ({ nota_id: d.id, dff: d.dff })));
      if (r.error) erros.push(`DFF: ${r.error.message}`); else dff = plan.dff.length;
    }
    const ordemOf = new Map(entries.map((e) => [e.nf, e.ordem]));
    const frete: Result["frete"] = [];
    for (const c of plan.frete) {
      const r = await supabase.rpc("definir_frete_manual", { _nota: c.id, _valor: c.para, _motivo: `Espelho de frete ${ordemOf.get(c.numero.replace(/\D/g, "")) ?? ""}`.trim() });
      if (r.error) erros.push(`NF ${c.numero}: ${r.error.message}`); else frete.push(c);
    }
    await qc.invalidateQueries();
    setBusy(false);
    setResult({ arquivos, lidas: new Set(entries.map((e) => e.nf)).size, frete, dff, semCalculo: plan.semCalculo, bloqueadas: plan.bloqueadas, naoEncontradas: plan.naoEncontradas, erros });
    if (!arquivos) toast.error("Nenhum espelho foi lido.");
  }

  return <>
    <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden aria-label="Arquivos de espelho de frete" onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; void run(files); }} />
    <Button variant="outline" disabled={busy} onClick={() => input.current?.click()} title="Importa um ou mais espelhos de frete (PDF): preenche o DFF e corrige o frete divergente"><FileUp className="mr-1 h-4 w-4" />{busy ? "Lendo espelho…" : "Importar espelho"}</Button>
    <Dialog open={!!result} onOpenChange={(o) => !o && setResult(null)}><DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
      <DialogHeader><DialogTitle>Espelho importado</DialogTitle><DialogDescription>{result?.arquivos ?? 0} arquivo(s) lido(s) · {result?.lidas ?? 0} nota(s) no espelho</DialogDescription></DialogHeader>
      {result && <div className="space-y-3 text-sm">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-md border p-2"><div className="text-2xl font-bold">{result.frete.length}</div><div className="text-xs text-muted-foreground">nota(s) com valor do frete alterado</div></div>
          <div className="rounded-md border p-2"><div className="text-2xl font-bold">{result.dff}</div><div className="text-xs text-muted-foreground">nota(s) com DFF adicionado</div></div>
        </div>
        {result.frete.length > 0 && <div><div className="font-semibold">Fretes alterados</div><ul className="text-xs font-mono">{result.frete.map((c) => <li key={c.numero}>NF {c.numero}: {fmtBRL(c.de)} → {fmtBRL(c.para)}</li>)}</ul></div>}
        {result.semCalculo.length > 0 && <div className="text-warning-tint-foreground"><b>{result.semCalculo.length} nota(s) ainda sem frete calculado</b> — o valor não foi alterado ({[...new Set(result.semCalculo.map((e) => e.destino))].join(", ")}). Depois que o frete dessas notas for calculado, importe o espelho de novo.<div className="text-xs font-mono">NF {nfs(result.semCalculo)}</div></div>}
        {result.bloqueadas.length > 0 && <div className="text-warning-tint-foreground"><b>{result.bloqueadas.length} nota(s) com valor diferente já enviadas para cobrança ou conferidas</b> — o valor não foi alterado.<div className="text-xs font-mono">NF {nfs(result.bloqueadas)}</div></div>}
        {result.naoEncontradas.length > 0 && <div className="text-muted-foreground"><b>{result.naoEncontradas.length} nota(s) do espelho não encontradas neste fornecedor.</b><div className="text-xs font-mono">NF {nfs(result.naoEncontradas)}</div></div>}
        {result.erros.length > 0 && <div className="text-destructive-ink"><b>Não aplicado:</b><ul className="text-xs">{result.erros.map((e) => <li key={e}>{e}</li>)}</ul></div>}
      </div>}
      <DialogFooter><Button onClick={() => setResult(null)}>Fechar</Button></DialogFooter>
    </DialogContent></Dialog>
  </>;
}
