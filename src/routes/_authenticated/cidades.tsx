import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { Download, Plus, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { pageHead } from "@/lib/page-head";
import { normCity, planCityImport, type CityPlan } from "@/lib/city-import";
import { useAuth } from "@/hooks/useAuth";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fmtNum } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/cidades")({
  head: () => pageHead("Cidades", "Cidades de destino e distância a partir de Teresina/PI para o cálculo do frete."),
  component: CidadesPage,
});

function CidadesPage() {
  const { canFinance } = useAuth();
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [edit, setEdit] = useState<{ id?: string; cidade: string; uf: string; km: string } | null>(null);
  const [plan, setPlan] = useState<CityPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: rows = [] } = useQuery({ queryKey: ["distancias"], enabled: canFinance, queryFn: async () => { const r = await supabase.from("distancias").select("id,cidade,uf,km").order("cidade"); if (r.error) throw r.error; return r.data; } });
  if (!canFinance) return <p>Acesso não autorizado.</p>;
  const refresh = () => qc.invalidateQueries({ queryKey: ["distancias"] });
  async function save() {
    if (!edit) return;
    const km = Number(edit.km.replace(",", "."));
    if (!edit.cidade.trim() || !/^[A-Za-z]{2}$/.test(edit.uf.trim()) || !Number.isFinite(km) || km < 0) { toast.error("Informe cidade, UF e distância válidas"); return; }
    const uf = edit.uf.trim().toUpperCase();
    const finalKm = normCity(edit.cidade) === "TERESINA" && uf === "PI" ? 0 : km;
    const dup = rows.find((r) => r.id !== edit.id && normCity(r.cidade) === normCity(edit.cidade) && r.uf === uf);
    if (dup) { toast.error("Cidade já cadastrada"); return; }
    const payload = { cidade: edit.cidade.trim(), uf, km: finalKm, fonte: "manual" };
    const r = edit.id ? await supabase.from("distancias").update(payload).eq("id", edit.id) : await supabase.from("distancias").insert(payload);
    if (r.error) toast.error(r.error.message); else { toast.success("Cidade salva"); setEdit(null); refresh(); }
  }
  function template() {
    const ws = XLSX.utils.aoa_to_sheet([["Cidade", "UF", "Distância (KM)"], ["Teresina", "PI", 0]]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Cidades"); XLSX.writeFile(wb, "modelo-cidades.xlsx");
  }
  async function read(file: File) {
    const wb = XLSX.read(await file.arrayBuffer());
    const ws = wb.Sheets[wb.SheetNames[0]!];
    if (!ws) { toast.error("Planilha vazia"); return; }
    setPlan(planCityImport(XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "" }), rows.map((r) => ({ ...r, km: Number(r.km) }))));
  }
  async function apply() {
    if (!plan) return;
    setBusy(true);
    try {
      if (plan.inserir.length) { const r = await supabase.from("distancias").insert(plan.inserir.map((c) => ({ ...c, fonte: "planilha" }))); if (r.error) throw r.error; }
      for (const u of plan.atualizar) { const r = await supabase.from("distancias").update({ km: u.km, fonte: "planilha" }).eq("id", u.id); if (r.error) throw r.error; }
      toast.success(`${plan.inserir.length} incluída(s), ${plan.atualizar.length} atualizada(s)`); setPlan(null); refresh();
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  }
  const list = rows.filter((r) => `${r.cidade} ${r.uf}`.toLowerCase().includes(busca.toLowerCase()));
  return <div>
    <PageHeader title="Cidades" subtitle="Distância de cada cidade a partir de Teresina/PI. Usada automaticamente no cálculo do frete por faixa."
      actions={<>
        <Button variant="outline" onClick={template}><Download className="h-4 w-4 mr-1" />Baixar modelo Excel</Button>
        <label className="inline-flex items-center h-9 px-3 border rounded-md text-sm cursor-pointer bg-background"><Upload className="h-4 w-4 mr-1" />Importar planilha
          <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) read(f); }} /></label>
        <Button onClick={() => setEdit({ cidade: "", uf: "PI", km: "" })}><Plus className="h-4 w-4 mr-1" />Nova cidade</Button>
      </>} />
    <Input className="max-w-sm mb-3" placeholder="Buscar cidade" value={busca} onChange={(e) => setBusca(e.target.value)} />
    <div className="bg-card border rounded-md overflow-auto"><table className="table-erp">
      <thead><tr><th>Cidade</th><th>UF</th><th className="text-right">Distância de Teresina (km)</th><th /></tr></thead>
      <tbody>{list.map((r) => <tr key={r.id}><td>{r.cidade}</td><td>{r.uf}</td><td className="text-right">{fmtNum(Number(r.km), 1)}</td><td><Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setEdit({ id: r.id, cidade: r.cidade, uf: r.uf, km: String(r.km) })}>Editar</Button></td></tr>)}
        {!list.length && <tr><td colSpan={4} className="text-center text-muted-foreground py-6">Nenhuma cidade cadastrada.</td></tr>}</tbody>
    </table></div>
    <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
      <DialogContent className="max-w-sm"><DialogHeader><DialogTitle>{edit?.id ? "Editar cidade" : "Nova cidade"}</DialogTitle></DialogHeader>
        {edit && <div className="space-y-2">
          <div><Label>Nome da cidade</Label><Input aria-label="Nome da cidade" value={edit.cidade} onChange={(e) => setEdit({ ...edit, cidade: e.target.value })} /></div>
          <div><Label>UF</Label><Input aria-label="UF" maxLength={2} value={edit.uf} onChange={(e) => setEdit({ ...edit, uf: e.target.value.toUpperCase() })} /></div>
          <div><Label>Distância de Teresina (km)</Label><Input aria-label="Distância de Teresina (km)" inputMode="decimal" value={edit.km} onChange={(e) => setEdit({ ...edit, km: e.target.value })} /></div>
        </div>}
        <DialogFooter><Button onClick={save}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog open={!!plan} onOpenChange={(o) => !o && !busy && setPlan(null)}>
      <DialogContent className="max-w-lg"><DialogHeader><DialogTitle>Resumo da importação</DialogTitle></DialogHeader>
        {plan && <div className="text-sm space-y-2">
          <p><b>{plan.inserir.length}</b> nova(s) · <b>{plan.atualizar.length}</b> atualização(ões) de distância · {plan.iguais} sem alteração · <b>{plan.invalidas.length}</b> linha(s) inválida(s)</p>
          {plan.atualizar.length > 0 && <ul className="max-h-32 overflow-auto text-xs">{plan.atualizar.map((u) => <li key={u.id}>{u.cidade}/{u.uf}: {u.anterior} → {u.km} km</li>)}</ul>}
          {plan.invalidas.length > 0 && <ul className="max-h-32 overflow-auto text-xs text-destructive-ink">{plan.invalidas.map((i) => <li key={i.linha}>Linha {i.linha}: {i.motivo}</li>)}</ul>}
        </div>}
        <DialogFooter><Button variant="outline" onClick={() => setPlan(null)} disabled={busy}>Cancelar</Button><Button disabled={busy || !plan || (!plan.inserir.length && !plan.atualizar.length)} onClick={apply}>Confirmar importação</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}
