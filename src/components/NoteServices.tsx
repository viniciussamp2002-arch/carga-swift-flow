import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { dailyOf, unloadingOf, type NoteService, type UnloadReceipt } from "@/lib/note-services";
import { parseAmount } from "@/lib/supplier-billing";

export type Services = { manual: Map<string, NoteService>; recibos: UnloadReceipt[] };
const plain = (v: number | null | undefined) => (v == null ? "" : String(v).replace(".", ","));

/** A typed amount saved when the field loses focus; shows the stored value again when saving fails. */
export function AmountInput({ label, value, placeholder, save, className = "w-20" }: { label: string; value: number | null; placeholder?: string; save: (v: number | null) => Promise<boolean>; className?: string }) {
  const stored = plain(value);
  const [v, setV] = useState(stored);
  const [seen, setSeen] = useState(stored);
  if (seen !== stored) { setSeen(stored); setV(stored); }
  async function commit() {
    const n = parseAmount(v);
    if (Number.isNaN(n)) { toast.error("Informe um valor válido"); setV(stored); return; }
    if ((n ?? null) === (value ?? null)) { setV(stored); return; }
    if (!(await save(n))) setV(stored);
  }
  return <Input aria-label={label} inputMode="decimal" placeholder={placeholder} className={`h-7 text-right ${className}`} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />;
}

/**
 * Descarga and Diária cells of one Finance line. Unloading comes from the client unloading receipt until the office
 * types a value; a typed value is kept on the first note of the line so a grouped line never multiplies it.
 */
export function ServiceCells({ notas, services, only }: { notas: { id: string; numero: string }[]; services: Services; only?: "diaria" | "descarga" }) {
  const qc = useQueryClient();
  const ids = notas.map((n) => n.id);
  const label = notas.map((n) => n.numero).join(" / ");
  const u = unloadingOf(ids, services.manual, services.recibos);
  async function save(campo: "descarga" | "diaria", valor: number | null) {
    const res = await Promise.all(ids.map((id, i) => supabase.rpc("definir_servico_nota", { _nota: id, _campo: campo, _valor: (i === 0 ? valor : null) as number })));
    const failed = res.find((r) => r.error);
    qc.invalidateQueries({ queryKey: ["finance-billing"] });
    if (failed?.error) { toast.error(failed.error.message); return false; }
    return true;
  }
  return <>
    {only !== "diaria" && <td className="text-right">
      <AmountInput label={`Descarga NF ${label}`} value={u.valor} save={(v) => save("descarga", v)} className="w-24" />
      {u.recibos.length > 0 && <div className="text-[10px] text-muted-foreground" title="Valor puxado do recibo de descarga no cliente">Recibo nº {u.recibos.join(", ")}</div>}
    </td>}
    {only !== "descarga" && <td className="text-right"><AmountInput label={`Diária NF ${label}`} value={dailyOf(ids, services.manual)} save={(v) => save("diaria", v)} className="w-24" /></td>}
  </>;
}
