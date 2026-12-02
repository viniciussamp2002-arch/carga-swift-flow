import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cityKey, groupLabel, validateCityGroups, type CityGroup, type CityRef } from "@/lib/simple-freight";
import { fmtBRL } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Pop-up that edits a working copy of the supplier's city groups; nothing is stored until the freight rule is saved. */
export function CityGroupsDialog({ initial, cities, onClose, onConfirm }: { initial: CityGroup[]; cities: CityRef[]; onClose: () => void; onConfirm: (g: CityGroup[]) => void }) {
  const [groups, setGroups] = useState<CityGroup[]>(() => (initial.length ? initial.map((g) => ({ ...g, cidades: [...g.cidades] })) : [{ nome: "", valor: 0, cidades: [] }]));
  const [open, setOpen] = useState(0);
  const [search, setSearch] = useState("");
  const [onlyPicked, setOnlyPicked] = useState(false);
  const options = useMemo(() => { const m = new Map<string, CityRef>(); for (const c of cities) if (!m.has(cityKey(c))) m.set(cityKey(c), { cidade: c.cidade, uf: c.uf }); return [...m.values()]; }, [cities]);
  /** City key → index of the group that holds it. */
  const owner = useMemo(() => { const m = new Map<string, number>(); groups.forEach((g, i) => g.cidades.forEach((c) => m.set(cityKey(c), i))); return m; }, [groups]);
  const patch = (i: number, p: Partial<CityGroup>) => setGroups(groups.map((g, j) => (j === i ? { ...g, ...p } : g)));
  const toggle = (i: number, c: CityRef, on: boolean) => { const g = groups[i]; if (!g) return; patch(i, { cidades: on ? [...g.cidades, c] : g.cidades.filter((x) => cityKey(x) !== cityKey(c)) }); };
  const expand = (i: number) => { setOpen(open === i ? -1 : i); setSearch(""); setOnlyPicked(false); };
  function confirm() {
    const err = validateCityGroups(groups);
    if (err) { toast.error(err); return; }
    onConfirm(groups.map((g) => ({ ...g, nome: g.nome.trim() })));
  }
  return <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
    <DialogContent className="max-w-2xl max-h-[90vh] overflow-auto">
      <DialogHeader>
        <DialogTitle>Valor fixo por grupo de cidades</DialogTitle>
        <DialogDescription>Notas destinadas a uma cidade do grupo pagam o frete do método de cálculo mais o valor fixo do grupo. O imposto incide sobre a soma. As demais cidades pagam só o método de cálculo.</DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        {groups.map((g, i) => {
          const picked = new Set(g.cidades.map(cityKey));
          const q = plain(search.trim());
          const shown = options.filter((c) => (!q || plain(`${c.cidade}/${c.uf}`).includes(q)) && (!onlyPicked || picked.has(cityKey(c))));
          const free = shown.filter((c) => { const o = owner.get(cityKey(c)); return o === undefined || o === i; });
          return <section key={i} aria-label={groupLabel(g, i)} className="border rounded-md">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-2">
              <button type="button" aria-expanded={open === i} className="flex items-center gap-2 min-w-0 text-left" onClick={() => expand(i)}>
                {open === i ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                <span className="font-semibold truncate">{groupLabel(g, i)}</span>
                <span className="text-xs text-muted-foreground truncate">{g.valor > 0 ? fmtBRL(g.valor) : "sem valor"} · {g.cidades.length} cidade(s)</span>
              </button>
              <Button type="button" size="icon" variant="ghost" aria-label={`Remover ${groupLabel(g, i)}`} onClick={() => { setGroups(groups.filter((_, j) => j !== i)); setOpen(-1); }}><Trash2 className="h-4 w-4" /></Button>
            </div>
            {open === i && <div className="border-t p-3 space-y-3">
              <div className="grid sm:grid-cols-2 gap-2">
                <div><Label className="text-[11px]">Nome do grupo (opcional)</Label><Input aria-label={`Nome do grupo ${i + 1}`} className="h-9" placeholder={`Grupo ${i + 1}`} value={g.nome} onChange={(e) => patch(i, { nome: e.target.value })} /></div>
                <div><Label className="text-[11px]">Valor fixo somado por nota fiscal (R$)</Label><Input aria-label={`Valor fixo do grupo ${i + 1}`} type="number" min="0" step="0.01" className="h-9" value={g.valor || ""} onChange={(e) => patch(i, { valor: Number(e.target.value) })} /></div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Input aria-label={`Buscar cidade do grupo ${i + 1}`} className="h-9 flex-1 min-w-40" placeholder="Buscar cidade" value={search} onChange={(e) => setSearch(e.target.value)} />
                <label className="flex items-center gap-2 text-xs"><Checkbox checked={onlyPicked} onCheckedChange={(v) => setOnlyPicked(v === true)} />Só as selecionadas</label>
                <Button type="button" size="sm" variant="outline" disabled={!free.some((c) => !picked.has(cityKey(c)))} onClick={() => patch(i, { cidades: [...g.cidades, ...free.filter((c) => !picked.has(cityKey(c)))] })}>Marcar as exibidas</Button>
                <Button type="button" size="sm" variant="ghost" disabled={!g.cidades.length} onClick={() => patch(i, { cidades: [] })}>Desmarcar todas</Button>
              </div>
              <div className="max-h-56 overflow-auto border rounded-md p-2 grid sm:grid-cols-2 gap-x-4 gap-y-1">
                {shown.map((c) => {
                  const o = owner.get(cityKey(c)); const taken = o !== undefined && o !== i; const other = taken ? groups[o] : undefined;
                  return <label key={cityKey(c)} className={`flex items-center gap-2 text-sm min-w-0 ${taken ? "text-muted-foreground" : ""}`}>
                    <Checkbox checked={picked.has(cityKey(c))} disabled={taken} onCheckedChange={(v) => toggle(i, c, v === true)} />
                    <span className="truncate">{c.cidade}/{c.uf}{other && o !== undefined ? ` — em ${groupLabel(other, o)}` : ""}</span>
                  </label>;
                })}
                {!shown.length && <p className="text-sm text-muted-foreground">{options.length ? "Nenhuma cidade encontrada." : "Nenhuma cidade cadastrada em Cadastros › Cidades."}</p>}
              </div>
            </div>}
          </section>;
        })}
        {!groups.length && <p className="text-sm text-muted-foreground">Nenhum grupo cadastrado.</p>}
        <Button type="button" size="sm" variant="outline" onClick={() => { setGroups([...groups, { nome: "", valor: 0, cidades: [] }]); setOpen(groups.length); setSearch(""); setOnlyPicked(false); }}><Plus className="h-4 w-4 mr-1" />Adicionar grupo de cidades</Button>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
        <Button type="button" onClick={confirm}>Concluir</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
