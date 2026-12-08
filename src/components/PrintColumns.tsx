import { useEffect, useRef, useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { resolvePrintColumns, type PrintColumn } from "@/lib/print-columns";

export type PrintColumnsState = {
  all: PrintColumn[];
  /** Always the latest choice, even inside a print function created before the choice changed. */
  readonly selected: string[];
  defaults: string[];
  set: (keys: string[] | null) => void;
  /** Asks which columns to print, then runs `print` in the same click (so the pop-up is not blocked). */
  ask: (print: () => void) => void;
  pending: (() => void) | null;
  cancel: () => void;
};

/** Columns chosen for one printed table, remembered on this device per table (`id`). */
export function usePrintColumns(id: string, all: PrintColumn[], defaults?: string[]): PrintColumnsState {
  const storage = `print-cols:${id}`;
  const [saved, setSaved] = useState<string[] | null>(null);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const live = useRef<string[]>([]);
  live.current = resolvePrintColumns(all, saved, defaults);
  useEffect(() => {
    try { const v: unknown = JSON.parse(localStorage.getItem(storage) ?? "null"); setSaved(Array.isArray(v) ? v.map(String) : null); } catch { setSaved(null); }
  }, [storage]);
  return {
    all, get selected() { return live.current; }, defaults: resolvePrintColumns(all, null, defaults),
    set: (keys) => { live.current = resolvePrintColumns(all, keys, defaults); setSaved(keys); try { if (keys) localStorage.setItem(storage, JSON.stringify(keys)); else localStorage.removeItem(storage); } catch { /* choice stays for this visit */ } },
    ask: (print) => setPending(() => print), pending, cancel: () => setPending(null),
  };
}

/** Column choice shown when the user clicks a print button; mount once beside the button(s) that call `cols.ask`. */
export function PrintColumnsDialog({ cols }: { cols: PrintColumnsState }) {
  return <Dialog open={!!cols.pending} onOpenChange={(o) => !o && cols.cancel()}>
    <DialogContent className="sm:max-w-md">{cols.pending && <Body cols={cols} print={cols.pending} />}</DialogContent>
  </Dialog>;
}

function Body({ cols, print }: { cols: PrintColumnsState; print: () => void }) {
  const [draft, setDraft] = useState(cols.selected);
  const [standard, setStandard] = useState(false);
  const pick = (keys: string[]) => { setStandard(false); setDraft(keys); };
  return <>
    <DialogHeader><DialogTitle>Colunas da impressão</DialogTitle>
      <DialogDescription>Marque o que deve sair no papel. A escolha fica guardada neste aparelho.</DialogDescription></DialogHeader>
    <div className="flex gap-2">
      <Button size="sm" variant="outline" className="h-8" onClick={() => pick(cols.all.map((c) => c.key))}>Selecionar todas</Button>
      <Button size="sm" variant="outline" className="h-8" onClick={() => { setDraft(cols.defaults); setStandard(true); }}>Restaurar padrão</Button>
      <span className="ml-auto self-center text-xs text-muted-foreground">{draft.length} de {cols.all.length}</span>
    </div>
    <div className="grid max-h-[50vh] grid-cols-2 gap-x-4 gap-y-2 overflow-auto rounded-md border p-3">
      {cols.all.map((c) => <label key={c.key} className="flex min-w-0 items-center gap-2 text-sm">
        <Checkbox checked={draft.includes(c.key)} onCheckedChange={(on) => pick(on === true ? [...draft, c.key] : draft.filter((k) => k !== c.key))} />
        <span className="truncate">{c.label}</span></label>)}
    </div>
    <DialogFooter>
      <Button variant="outline" onClick={cols.cancel}>Cancelar</Button>
      <Button disabled={!draft.length} onClick={() => { cols.set(standard ? null : draft); cols.cancel(); print(); }}><Printer className="h-4 w-4 mr-1" />Imprimir</Button>
    </DialogFooter>
  </>;
}
