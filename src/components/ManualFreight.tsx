import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { History, Pencil } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { calculationOf, currentFreightValue, manualFreightChange, parseMoneyBR, type FreightFinance } from "@/lib/finance-summary";
import { fmtBRL, fmtDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type ManualFreightItem = { id: string; numero?: string | null; finance: FreightFinance | null };

const CLOSED = ["conferido", "pronto_faturamento", "faturado"];
const money = (value: number) => value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Discreet marker shown beside a freight value that was typed by hand instead of calculated. */
export function ManualFreightMark({ items }: { items: ManualFreightItem[] }) {
  const changed = items.map(item => ({ item, change: manualFreightChange(item.finance) })).filter(x => x.change);
  if (!changed.length) return null;
  const title = changed.map(({ item, change }) => `${item.numero ? `NF ${item.numero}: ` : ""}calculado ${fmtBRL(change!.calculado)} → alterado para ${fmtBRL(change!.manual)}`).join("\n");
  return <Pencil className="inline h-3 w-3 ml-1 text-muted-foreground" aria-label="Valor alterado manualmente" data-testid="frete-manual-mark"><title>{`Valor alterado manualmente\n${title}`}</title></Pencil>;
}

/** Office-only correction of the freight value of one note (or each note of a grouped line); every change is logged by the server. */
export function ManualFreightDialog({ items, onClose }: { items: ManualFreightItem[]; onClose: () => void }) {
  const client = useQueryClient();
  const editable = items.filter(item => currentFreightValue(item.finance) != null);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(editable.map(item => [item.id, money(currentFreightValue(item.finance) ?? 0)])));
  const [motivo, setMotivo] = useState("");
  const [saving, setSaving] = useState(false);
  const ids = editable.map(item => item.id);
  const history = useQuery({
    queryKey: ["frete-alteracoes", [...ids].sort().join(",")],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("frete_alteracoes_manuais").select("id,nota_id,valor_calculado,valor_anterior,valor_novo,motivo,registrado_por_nome,created_at").in("nota_id", ids).order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const numero = (id: string) => items.find(item => item.id === id)?.numero;

  async function apply(changes: { id: string; valor: number | null }[]) {
    if (!changes.length) { onClose(); return; }
    setSaving(true);
    try {
      for (const change of changes) {
        const { error } = await supabase.rpc("definir_frete_manual", { _nota: change.id, _valor: change.valor as number, _motivo: motivo.trim() });
        if (error) throw new Error(`${numero(change.id) ? `NF ${numero(change.id)}: ` : ""}${error.message}`);
      }
      toast.success(changes.length > 1 ? "Valores de frete alterados." : "Valor do frete alterado.");
      await client.invalidateQueries();
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível alterar o valor.");
      await client.invalidateQueries();
    } finally { setSaving(false); }
  }

  function save() {
    const changes: { id: string; valor: number | null }[] = [];
    for (const item of editable) {
      const parsed = parseMoneyBR(values[item.id] ?? "");
      if (parsed == null) { toast.error(`Informe um valor válido${item.numero ? ` para a NF ${item.numero}` : ""}.`); return; }
      if (parsed !== currentFreightValue(item.finance)) changes.push({ id: item.id, valor: parsed });
    }
    void apply(changes);
  }

  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}><DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
    <DialogHeader><DialogTitle>Alterar valor do frete</DialogTitle><DialogDescription>O valor calculado pelo sistema fica guardado e a alteração entra no histórico com seu nome, data e os dois valores.</DialogDescription></DialogHeader>
    {!editable.length ? <p className="text-sm text-muted-foreground">O frete ainda não foi calculado; o valor só pode ser alterado depois do cálculo.</p> : <div className="space-y-3">
      {editable.map(item => {
        const calc = Number(calculationOf(item.finance)?.total ?? 0), change = manualFreightChange(item.finance), closed = CLOSED.includes(String(item.finance?.estado_frete ?? ""));
        return <div key={item.id} className="rounded-md border p-2 space-y-1">
          <div className="flex items-end gap-2">
            <div className="flex-1"><Label htmlFor={`frete-manual-${item.id}`}>{item.numero ? `NF ${item.numero}` : "Valor do frete"} (R$)</Label>
              <Input id={`frete-manual-${item.id}`} inputMode="decimal" disabled={closed || saving} value={values[item.id] ?? ""} onChange={event => setValues({ ...values, [item.id]: event.target.value })} onKeyDown={event => { if (event.key === "Enter") save(); }} /></div>
            {change && !closed && <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => void apply([{ id: item.id, valor: null }])}>Voltar ao calculado</Button>}
          </div>
          <p className="text-xs text-muted-foreground">Calculado pelo sistema: <b>{fmtBRL(calc)}</b>{change ? ` · hoje vale ${fmtBRL(change.manual)} (alterado manualmente)` : ""}{closed ? " · frete já conferido ou faturado, não pode mais ser alterado" : ""}</p>
        </div>;
      })}
      <div><Label htmlFor="frete-manual-motivo">Observação (opcional)</Label><Input id="frete-manual-motivo" value={motivo} disabled={saving} onChange={event => setMotivo(event.target.value)} placeholder="Ex.: valor conferido com o fornecedor" /></div>
      <section><h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1"><History className="inline h-3.5 w-3.5 mr-1" />Histórico de alterações</h4>
        {history.isPending ? <p className="text-xs text-muted-foreground">Carregando…</p> : history.error ? <p role="alert" className="text-xs text-destructive">Não foi possível carregar o histórico.</p> : !history.data.length ? <p className="text-xs text-muted-foreground">Nenhuma alteração manual registrada.</p> : <ul className="text-xs space-y-1" data-testid="frete-manual-historico">
          {history.data.map(row => <li key={row.id} className="rounded border bg-muted/30 px-2 py-1">{numero(row.nota_id) && items.length > 1 ? <b>NF {numero(row.nota_id)} · </b> : null}{fmtBRL(Number(row.valor_anterior))} → <b>{fmtBRL(Number(row.valor_novo))}</b> <span className="text-muted-foreground">(calculado {fmtBRL(Number(row.valor_calculado))}) · {row.registrado_por_nome ?? "Usuário"} · {fmtDateTime(row.created_at)}{row.motivo ? ` · ${row.motivo}` : ""}</span></li>)}
        </ul>}
      </section>
    </div>}
    <DialogFooter><Button variant="outline" disabled={saving} onClick={onClose}>Fechar</Button>{editable.length > 0 && <Button disabled={saving} onClick={save}>{saving ? "Salvando…" : "Salvar valor"}</Button>}</DialogFooter>
  </DialogContent></Dialog>;
}

/** Freight amount that opens the manual correction dialog when clicked; pending amounts stay plain text. */
export function EditableFreight({ items, children, className }: { items: ManualFreightItem[]; children: React.ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  if (!items.some(item => currentFreightValue(item.finance) != null)) return <>{children}</>;
  return <><button type="button" title="Clique para alterar o valor do frete" className={`underline decoration-dotted underline-offset-2 hover:text-primary ${className ?? ""}`} onClick={event => { event.stopPropagation(); event.preventDefault(); setOpen(true); }}>{children}</button><ManualFreightMark items={items} />{open && <ManualFreightDialog items={items} onClose={() => setOpen(false)} />}</>;
}
