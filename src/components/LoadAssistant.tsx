import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/StatusBadge";
import { NotaLink } from "@/components/Consulta";
import { planejarNotas, usePlanejamentos } from "@/components/Planning";
import { useClientAliases } from "@/hooks/useClientAliases";
import { useSupplierNames } from "@/hooks/useSupplierNames";
import { sugerirMontagem } from "@/lib/load-assistant.functions";
import { LEFT_REASON_LABEL, loadsView, moveCity, planNumbers, type AiPlan, type Assignment, type AssistNote, type AssistVehicle } from "@/lib/load-assistant";
import { parseDecimal } from "@/lib/archive";
import { fmtDate, fmtKg, fmtNum } from "@/lib/format";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, ClipboardPen, Loader2, Save, Sparkles } from "lucide-react";

type Suggestion = { notas: AssistNote[]; veiculos: AssistVehicle[]; plano: AiPlan; distribuicao: Assignment; avisos: { aguardandoAgendamento: number; romaneios: number }; historico: number };
const SITUACAO: Record<string, string> = { disponivel: "Disponível", em_rota: "Em rota", manutencao: "Manutenção", inativo: "Inativo" };

/** Assistant tab of Montagem de Cargas: suggests, the office adjusts and confirms. A confirmed suggestion only becomes preliminary plans. */
export function LoadAssistant() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const alias = useClientAliases();
  const supplierName = useSupplierNames();
  const sugerir = useServerFn(sugerirMontagem);
  const { data: planos = [] } = usePlanejamentos();
  const { data: veiculos = [], isPending: loadingCars } = useQuery({
    queryKey: ["assistente-veiculos"],
    queryFn: async () => { const r = await supabase.from("veiculos").select("id,placa,tipo,modelo,capacidade_kg,situacao").neq("situacao", "inativo").order("placa"); if (r.error) throw r.error; return r.data ?? []; },
  });
  const { data: saved } = useQuery({
    queryKey: ["assistente-orientacoes"],
    queryFn: async () => { const r = await supabase.from("assistente_montagem_orientacoes").select("texto,updated_at,updated_by_nome").maybeSingle(); if (r.error) throw r.error; return r.data ?? { texto: "", updated_at: null, updated_by_nome: null }; },
  });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [caps, setCaps] = useState<Record<string, string>>({});
  const [rules, setRules] = useState<string | null>(null);
  const [hoje, setHoje] = useState("");
  const [sug, setSug] = useState<Suggestion | null>(null);
  const [asg, setAsg] = useState<Assignment | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (saved && rules === null) setRules(saved.texto); }, [saved, rules]);

  const capOf = (v: { placa: string; capacidade_kg: number | null }) => caps[v.placa] ?? (Number(v.capacidade_kg) > 0 ? String(Math.round(Number(v.capacidade_kg))) : "");
  const chosen = veiculos.filter((v) => picked.has(v.placa)).map((v) => ({ placa: v.placa, capacidade: parseDecimal(capOf(v)) ?? 0 }));
  const missing = chosen.filter((v) => !(v.capacidade > 0 && v.capacidade <= 80000));

  const saveRules = useMutation({
    mutationFn: async () => { const r = await supabase.from("assistente_montagem_orientacoes").upsert({ id: true, texto: (rules ?? "").trim() }); if (r.error) throw new Error(r.error.message); },
    onSuccess: () => { toast.success("Orientações salvas"); qc.invalidateQueries({ queryKey: ["assistente-orientacoes"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const ask = useMutation({
    mutationFn: () => sugerir({ data: { veiculos: chosen, hoje } }),
    onSuccess: (r) => {
      if (r.erro) { toast.error(r.erro); return; }
      const s = JSON.parse(r.json) as Suggestion;
      setSug(s); setAsg(s.distribuicao); setOpen(new Set());
    },
    onError: () => toast.error("A assistente não conseguiu responder agora. Nada foi alterado; tente de novo."),
  });

  const view = useMemo(() => (sug && asg ? loadsView(sug.notas, asg, sug.veiculos) : null), [sug, asg]);
  const filled = view?.cargas.filter((c) => c.notas.length) ?? [];
  const move = (cidade: string, from: string | null, to: string | null) => { if (sug && asg) setAsg(moveCity(asg, sug.notas, cidade, from, to)); };
  const toggle = (k: string) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  /** Each vehicle becomes one preliminary plan through the normal planning action; nothing here creates an official load. */
  async function criar(placas: string[]) {
    if (!sug || !asg || !view) return;
    const targets = view.cargas.filter((c) => placas.includes(c.placa) && c.notas.length);
    const numeros = planNumbers(planos.map((p) => p.numero), targets.length);
    setBusy(true);
    let done = 0; let last: string | null = null; let next = asg; let notas = sug.notas;
    try {
      for (const [i, c] of targets.entries()) {
        // The suggestion may be minutes old: only notes that are still free may enter the plan, so nobody else's plan loses a note.
        const ids = c.notas.map((n) => n.id); const taken: string[] = [];
        for (let k = 0; k < ids.length; k += 80) {
          const chk = await supabase.from("notas_fiscais").select("id,numero,status,recebida,carga_id,planejamento_id,romaneio_id").in("id", ids.slice(k, k + 80));
          if (chk.error) throw new Error("Não foi possível conferir as notas. Tente de novo.");
          const free = new Map((chk.data ?? []).map((r) => [r.id, r.status === "disponivel" && r.recebida !== false && !r.carga_id && !r.planejamento_id && !r.romaneio_id]));
          for (const n of c.notas.slice(k, k + 80)) if (!free.get(n.id)) taken.push(n.numero);
        }
        if (taken.length) throw new Error(`${c.placa}: a(s) NF ${taken.slice(0, 8).join(", ")}${taken.length > 8 ? "…" : ""} já não está(ão) livre(s). Clique em "Sugerir de novo".`);
        const id = await planejarNotas(null, { numero: numeros[i]!, identificacao: `Assistente · ${c.placa}`, observacoes: sug.plano.cargas.find((p) => p.placa === c.placa)?.motivo ?? "" }, c.notas.map((n) => n.id));
        if (!id) break;
        const seq = await supabase.from("planejamentos").update({ sequencia: c.cidades.map((x) => x.cidade) }).eq("id", id);
        if (seq.error) toast.error(`Planejamento ${numeros[i]} criado, mas a ordem das cidades não foi salva`);
        const gone = new Set(c.notas.map((n) => n.id));
        notas = notas.filter((n) => !gone.has(n.id));
        next = { ...next, carro: Object.fromEntries(Object.entries(next.carro).filter(([k]) => !gone.has(k))), ordem: { ...next.ordem, [c.placa]: [] } };
        done += 1; last = id;
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível criar o planejamento");
    } finally {
      setBusy(false); setSug({ ...sug, notas }); setAsg(next); qc.invalidateQueries();
    }
    if (done) {
      toast.success(done === 1 ? "1 planejamento criado" : `${done} planejamentos criados`);
      if (done === targets.length && last) navigate({ to: "/cargas", search: done === 1 ? { aba: "planejamentos", p: last } : { aba: "planejamentos" } });
    }
  }

  return <div className="space-y-3">
    <div className="rounded-md border bg-card p-3 space-y-3">
      <div>
        <h2 className="text-sm font-semibold">1. Quais carros estão disponíveis hoje?</h2>
        <p className="text-xs text-muted-foreground">Marque os carros e confira quantos quilos cada um leva. A assistente só usa os carros marcados.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {veiculos.map((v) => { const on = picked.has(v.placa); return <div key={v.id} className={`rounded-md border p-2 ${on ? "border-primary bg-primary/5" : ""}`}>
          <label className="flex items-center gap-2 cursor-pointer">
            <Checkbox aria-label={`Usar o carro ${v.placa}`} checked={on} onCheckedChange={() => setPicked((s) => { const n = new Set(s); if (n.has(v.placa)) n.delete(v.placa); else n.add(v.placa); return n; })} />
            <span className="font-mono font-semibold text-sm">{v.placa}</span>
            <span className="min-w-0 truncate text-xs text-muted-foreground">{[v.tipo, v.modelo].filter(Boolean).join(" ")}</span>
            {v.situacao !== "disponivel" && <StatusBadge className="ml-auto shrink-0 bg-warning/15 text-warning-tint-foreground border-warning/40">{SITUACAO[v.situacao] ?? v.situacao}</StatusBadge>}
          </label>
          {on && <div className="mt-2 flex items-center gap-2">
            <Label htmlFor={`cap-${v.id}`} className="text-[11px] shrink-0">Leva até (kg)</Label>
            <Input id={`cap-${v.id}`} inputMode="numeric" className="h-8" placeholder="Ex.: 14.000" value={capOf(v)} onChange={(e) => setCaps({ ...caps, [v.placa]: e.target.value })} />
          </div>}
        </div>; })}
        {!veiculos.length && <p className="text-sm text-muted-foreground">{loadingCars ? "Carregando carros…" : "Nenhum veículo cadastrado. Cadastre em Cadastros › Veículos."}</p>}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="assist-regras" className="text-[11px]">Orientações fixas (valem sempre)</Label>
          <Textarea id="assist-regras" rows={4} maxLength={4000} value={rules ?? ""} onChange={(e) => setRules(e.target.value)}
            placeholder="Ex.: Picos e Floriano nunca vão no mesmo carro. Teresina sai sempre em carro separado. Parnaíba descarrega por último." />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" className="h-8" disabled={saveRules.isPending || rules === null || (rules ?? "").trim() === (saved?.texto ?? "")} onClick={() => saveRules.mutate()}><Save className="h-3.5 w-3.5 mr-1" />Salvar orientações</Button>
            {saved?.updated_at && <span className="text-[11px] text-muted-foreground">Última alteração: {fmtDate(saved.updated_at)}{saved.updated_by_nome ? ` · ${saved.updated_by_nome}` : ""}</span>}
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="assist-hoje" className="text-[11px]">Alguma orientação só para hoje? (opcional)</Label>
          <Textarea id="assist-hoje" rows={4} maxLength={1000} value={hoje} onChange={(e) => setHoje(e.target.value)} placeholder="Ex.: Hoje priorizar o sul do estado. O carro NHW7F63 só pode ir até Campo Maior." />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button className="h-9" disabled={!chosen.length || missing.length > 0 || ask.isPending || busy} onClick={() => ask.mutate()}>
          {ask.isPending ? <Loader2 className="h-4 w-4 mr-1 animate-spin motion-reduce:animate-none" /> : <Sparkles className="h-4 w-4 mr-1" />}{ask.isPending ? "Montando a sugestão…" : sug ? "Sugerir de novo" : "Sugerir cargas"}
        </Button>
        <span className="text-xs text-muted-foreground" role="status">
          {ask.isPending ? "A assistente está lendo o histórico das cargas. Pode levar até um minuto."
            : !chosen.length ? "Marque pelo menos um carro."
            : missing.length ? `Informe quantos quilos leva: ${missing.map((m) => m.placa).join(", ")}.`
            : `${chosen.length} carro(s) marcado(s). A sugestão não altera nada até você criar os planejamentos.`}
        </span>
      </div>
    </div>

    {sug && view && <div className="space-y-3">
      <div className="rounded-md border bg-card p-3 space-y-1">
        <h2 className="text-sm font-semibold">2. Sugestão da assistente</h2>
        {sug.plano.resumo && <p className="text-sm">{sug.plano.resumo}</p>}
        <p className="text-xs text-muted-foreground">
          Baseada em {sug.historico} carga(s) que já saíram e em {sug.notas.length} nota(s) livre(s) no depósito.
          {sug.avisos.aguardandoAgendamento > 0 && ` ${sug.avisos.aguardandoAgendamento} nota(s) de clientes com agendamento ainda sem data ficaram de fora.`}
          {sug.avisos.romaneios > 0 && ` ${sug.avisos.romaneios} nota(s) de romaneio do Rancheiro não entram aqui.`}
        </p>
        {filled.length > 1 && <Button size="sm" className="h-8 mt-1" disabled={busy} onClick={() => criar(filled.map((c) => c.placa))}><ClipboardPen className="h-3.5 w-3.5 mr-1" />Criar os {filled.length} planejamentos</Button>}
      </div>
      <div className="grid gap-3 xl:grid-cols-2">
        {view.cargas.map((c) => { const motivo = sug.plano.cargas.find((p) => p.placa === c.placa)?.motivo; const over = c.excesso > 0; return <section key={c.placa} aria-label={`Carro ${c.placa}`} className="rounded-md border bg-card">
          <div className="p-3 space-y-2">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <div className="min-w-0"><span className="font-mono font-semibold">{c.placa}</span><span className="ml-2 text-xs text-muted-foreground">{c.notas.length} nota(s) · {fmtNum(c.volumes)} vol.</span></div>
              <Button size="sm" variant="outline" className="h-8 text-xs" disabled={busy || !c.notas.length} onClick={() => criar([c.placa])}><ClipboardPen className="h-3.5 w-3.5 mr-1" />Criar planejamento</Button>
            </div>
            <div>
              <div className="flex justify-between text-xs"><span className={over ? "font-semibold text-destructive-ink" : ""}>{fmtKg(c.peso)} de {fmtKg(c.capacidade)}</span><span className={over ? "font-semibold text-destructive-ink" : "text-muted-foreground"}>{c.ocupacao}%</span></div>
              <div className="mt-1 h-2 rounded-full bg-muted overflow-hidden" role="img" aria-label={`Ocupação de ${c.ocupacao}%`}><div className={`h-full ${over ? "bg-destructive" : "bg-primary"}`} style={{ width: `${Math.min(100, c.ocupacao)}%` }} /></div>
              {over && <p className="mt-1 text-xs text-destructive-ink">Passou {fmtKg(c.excesso)} do que o carro leva. Mova uma cidade para outro carro.</p>}
            </div>
            {motivo && <p className="text-xs text-muted-foreground">{motivo}</p>}
            {!c.notas.length && <p className="text-xs text-muted-foreground">Nenhuma cidade neste carro.</p>}
          </div>
          {c.cidades.map((city, i) => <CityRow key={city.cidade} k={`${c.placa}|${city.cidade}`} pos={i + 1} city={city} open={open} toggle={toggle} from={c.placa} cars={sug.veiculos} move={move} busy={busy} name={(n) => alias(n.cliente ?? "", n.cnpj_destinatario)} supplier={(n) => supplierName(n.fornecedor, n.cnpj_emissor)} />)}
        </section>; })}
      </div>
      {view.fora.length > 0 && <section aria-label="Notas que ficaram de fora" className="rounded-md border bg-card">
        <div className="p-3"><h3 className="text-sm font-semibold">Ficaram de fora ({view.fora.reduce((s, f) => s + f.notas.length, 0)} nota(s) · {fmtKg(view.fora.reduce((s, f) => s + f.peso, 0))})</h3>
          <p className="text-xs text-muted-foreground">Continuam livres no depósito. Você pode colocar a cidade em um dos carros.</p></div>
        {view.fora.map((city) => { const why = [...new Set(city.notas.map((n) => asg!.fora[n.id]).filter(Boolean))].map((r) => LEFT_REASON_LABEL[r!]).join("; "); const ai = sug.plano.fora.find((f) => f.cidade === city.cidade)?.motivo;
          return <CityRow key={city.cidade} k={`fora|${city.cidade}`} city={city} note={ai || why} open={open} toggle={toggle} from={null} cars={sug.veiculos} move={move} busy={busy} name={(n) => alias(n.cliente ?? "", n.cnpj_destinatario)} supplier={(n) => supplierName(n.fornecedor, n.cnpj_emissor)} />; })}
      </section>}
    </div>}
  </div>;
}

function CityRow({ k, pos, city, note, open, toggle, from, cars, move, busy, name, supplier }: {
  k: string; pos?: number; city: { cidade: string; notas: AssistNote[]; peso: number }; note?: string; open: Set<string>; toggle: (k: string) => void;
  from: string | null; cars: AssistVehicle[]; move: (cidade: string, from: string | null, to: string | null) => void; busy: boolean;
  name: (n: AssistNote) => string; supplier: (n: AssistNote) => string;
}) {
  const isOpen = open.has(k);
  return <div className="border-t">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-1.5">
      <button type="button" className="flex min-w-0 items-center gap-1.5 text-left text-sm" aria-expanded={isOpen} onClick={() => toggle(k)}>
        {isOpen ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
        <span className="min-w-0"><span className="font-medium">{pos ? `${pos}. ` : ""}{city.cidade}</span>
          <span className="block text-xs text-muted-foreground">{city.notas.length} nota(s) · {fmtKg(city.peso)}{note ? ` · ${note}` : ""}</span></span>
      </button>
      <select aria-label={`Mover ${city.cidade}`} className="h-8 max-w-[9.5rem] rounded-md border bg-background px-2 text-xs" value="" disabled={busy}
        onChange={(e) => { if (e.target.value) move(city.cidade, from, e.target.value === "fora" ? null : e.target.value); }}>
        <option value="">Mover para…</option>
        {cars.filter((v) => v.placa !== from).map((v) => <option key={v.placa} value={v.placa}>{v.placa}</option>)}
        {from && <option value="fora">Tirar da sugestão</option>}
      </select>
    </div>
    {isOpen && <div className="overflow-x-auto border-t bg-muted/30">
      <table className="table-erp">
        <thead><tr><th>NF</th><th>Cliente</th><th>Fornecedor</th><th className="text-right">Peso</th><th className="text-right">Volumes</th><th>Agendada</th></tr></thead>
        <tbody>{city.notas.map((n) => <tr key={n.id}>
          <td className="font-mono"><NotaLink id={n.id} numero={n.numero} /></td><td>{name(n) || "—"}</td><td>{supplier(n) || "—"}</td>
          <td className="text-right">{fmtKg(n.peso)}</td><td className="text-right">{fmtNum(n.volumes)}</td><td>{n.agendada ? fmtDate(n.agendada) : "—"}</td>
        </tr>)}</tbody>
      </table>
    </div>}
  </div>;
}
