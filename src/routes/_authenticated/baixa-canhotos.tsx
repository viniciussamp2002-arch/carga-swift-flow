import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, CheckCircle2, FileUp, Search, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { pageHead } from "@/lib/page-head";
import { useAuth } from "@/hooks/useAuth";
import { useClientAliases } from "@/hooks/useClientAliases";
import { useSupplierNames } from "@/hooks/useSupplierNames";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LiveDot } from "@/components/LiveDot";
import { CargaLink } from "@/components/Consulta";
import { RecusaDialog } from "@/components/Refusal";
import { RetornoNotaDialog } from "@/components/OutboundLoadActions";
import { deliverFromOffice } from "@/lib/office-delivery";
import { canOfficeDeliverNote } from "@/lib/load-lifecycle";
import { canReturnNote } from "@/lib/load-delivery-progress";
import { numberVariants } from "@/lib/office-mobile";
import { matchByNumber } from "@/lib/refusal";
import { fmtKg } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/baixa-canhotos")({
  head: () => pageHead("Baixa de Canhotos", "Baixa rápida das notas em rota pelo computador."),
  component: BaixaCanhotosPage,
});

const FIELDS = "id,numero,numeros_agrupados,cliente,cnpj_destinatario,fornecedor,cnpj_emissor,cidade,uf,peso,status,recebida,carga_id";
const LOAD = "id,numero,status,situacao,placa,motoristas:motorista_id(nome),veiculos:veiculo_id(placa)";
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza" }).format(new Date());
type Done = { id: string; numero: string; cliente: string; resultado: string };

function BaixaCanhotosPage() {
  const { canWrite, user } = useAuth();
  const qc = useQueryClient();
  const alias = useClientAliases();
  const supplierName = useSupplierNames();
  const inputRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [term, setTerm] = useState("");
  const [nota, setNota] = useState<any | null>(null);
  const [options, setOptions] = useState<any[]>([]);
  const [data, setData] = useState(hoje());
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done[]>([]);
  const [dialog, setDialog] = useState<"recusa" | "retorno" | null>(null);

  const { data: pending = [], isPending } = useQuery({
    queryKey: ["baixa-rapida-pendentes"], enabled: canWrite, refetchInterval: 60000,
    queryFn: async () => {
      const r = await supabase.from("notas_fiscais").select(`${FIELDS},cargas:carga_id!inner(${LOAD})`)
        .eq("cargas.situacao", "ativa").in("cargas.status", ["em_rota", "finalizada"]).eq("status", "em_rota").order("numero");
      if (r.error) throw r.error;
      return (r.data ?? []) as any[];
    },
  });
  const groups = useMemo(() => {
    const map = new Map<string, { carga: any; notas: any[] }>();
    for (const n of pending) { const g = map.get(n.carga_id) ?? { carga: n.cargas, notas: [] }; g.notas.push(n); map.set(n.carga_id, g); }
    return [...map.values()].sort((a, b) => Number(b.carga.numero) - Number(a.carga.numero));
  }, [pending]);

  const pick = (n: any) => { setNota(n); setOptions([]); setTerm(""); setFile(null); setTimeout(() => confirmRef.current?.focus(), 0); };
  const reset = () => { setNota(null); setOptions([]); setFile(null); setTerm(""); setTimeout(() => inputRef.current?.focus(), 0); };

  async function search() {
    const typed = term.trim();
    if (!typed) return;
    const hits = matchByNumber(typed, pending);
    if (hits.length === 1) return pick(hits[0]);
    if (hits.length > 1) return setOptions(hits);
    // Not on the road: a loose note in the depot can also receive office delivery.
    const variants = [...new Set([typed, ...numberVariants([typed])])];
    setBusy(true);
    const r = await supabase.from("notas_fiscais").select(`${FIELDS},cargas:carga_id(${LOAD})`).in("numero", variants).eq("recebida", true).limit(20);
    setBusy(false);
    if (r.error) { toast.error("Não foi possível pesquisar a nota"); return; }
    const found = (r.data ?? []) as any[];
    const ok = found.filter((n) => canOfficeDeliverNote(n));
    if (ok.length === 1) return pick(ok[0]);
    if (ok.length > 1) return setOptions(ok);
    toast.error(found.some((n) => n.status === "entregue") ? `NF ${typed} já está entregue` : found.length ? `NF ${typed} não pode receber baixa agora` : `Nenhuma nota ${typed} aguardando baixa`);
    inputRef.current?.select();
  }

  async function confirmar() {
    if (!nota || !user || !data || busy) return;
    setBusy(true);
    try {
      await deliverFromOffice({ notaId: nota.id, data, userId: user.id, file });
      toast.success(`NF ${nota.numero} entregue${file ? " com canhoto" : " (sem canhoto anexado)"}`);
      setDone((prev) => [{ id: nota.id, numero: nota.numero, cliente: alias(nota.cliente, nota.cnpj_destinatario), resultado: file ? "Entregue · canhoto anexado" : "Entregue · sem canhoto" }, ...prev]);
      qc.invalidateQueries();
      reset();
    } catch (e: any) { toast.error(e.message ?? "Baixa não concluída"); } finally { setBusy(false); }
  }
  const closed = (resultado: string) => { if (nota) setDone((prev) => [{ id: nota.id, numero: nota.numero, cliente: alias(nota.cliente, nota.cnpj_destinatario), resultado }, ...prev]); reset(); };
  const takeFile = (f: File | null | undefined) => { if (!f) return; if (!/^(image\/|application\/pdf)/.test(f.type)) { toast.error("Use foto ou PDF do canhoto"); return; } setFile(f); };

  if (!canWrite) return <p className="p-4 text-sm">A baixa de canhotos é feita pelo escritório.</p>;
  const emCarga = nota?.cargas && canReturnNote(nota.cargas, nota);

  return (
    <div onPaste={(e) => { if (nota) takeFile(e.clipboardData.files[0]); }}>
      <PageHeader title="Baixa de Canhotos" subtitle={`${pending.length} nota(s) em rota aguardando baixa • digite o número, confira e confirme`}
        actions={<Link to="/entregas"><Button size="sm" variant="outline" className="h-8">Entregas em Rota</Button></Link>} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] items-start">
        <div className="space-y-3">
          <form className="rounded-md border bg-card p-3" onSubmit={(e) => { e.preventDefault(); void search(); }}>
            <Label htmlFor="baixa-numero" className="text-sm font-semibold">1. Número da nota</Label>
            <div className="mt-1 flex gap-2">
              <Input id="baixa-numero" ref={inputRef} autoFocus inputMode="numeric" autoComplete="off" className="h-12 text-xl font-mono" placeholder="Digite e aperte Enter" value={term} onChange={(e) => setTerm(e.target.value)} />
              <Button type="submit" className="h-12" disabled={busy || !term.trim()}><Search className="h-4 w-4 mr-1" />Buscar</Button>
            </div>
            {options.length > 0 && <ul className="mt-2 divide-y rounded-md border" aria-label="Notas com este número">
              {options.map((n) => <li key={n.id}><button type="button" className="w-full p-2 text-left text-sm hover:bg-muted" onClick={() => pick(n)}><b className="font-mono">NF {n.numero}</b> · {supplierName(n.fornecedor, n.cnpj_emissor)} · {alias(n.cliente, n.cnpj_destinatario)} · {n.cidade}{n.cargas?.numero ? ` · carga #${n.cargas.numero}` : ""}</button></li>)}
            </ul>}
          </form>

          {nota ? <div className="rounded-md border-2 border-primary/50 bg-card p-3 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="text-sm font-semibold">2. Confira e confirme</div>
              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={reset}><X className="h-3.5 w-3.5 mr-1" />Não é esta nota</Button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-md bg-muted/40 p-2 text-sm">
              <div><div className="text-xs text-muted-foreground">NF</div><b className="font-mono text-lg">{nota.numero}</b></div>
              <div className="sm:col-span-2"><div className="text-xs text-muted-foreground">Cliente</div><b>{alias(nota.cliente, nota.cnpj_destinatario)}</b><div className="text-xs">{nota.cidade}{nota.uf ? `/${nota.uf}` : ""} · {fmtKg(nota.peso)}</div></div>
              <div><div className="text-xs text-muted-foreground">Fornecedor</div><b>{supplierName(nota.fornecedor, nota.cnpj_emissor)}</b></div>
              <div className="col-span-2 sm:col-span-4 text-xs text-muted-foreground">{nota.cargas?.numero ? `Carga #${nota.cargas.numero} · ${nota.cargas.motoristas?.nome ?? "motorista não informado"} · ${nota.cargas.veiculos?.placa ?? (nota.cargas.placa || "placa não informada")}` : "Nota sem carga (baixa direta)"}</div>
            </div>
            <div className="grid sm:grid-cols-[180px_minmax(0,1fr)] gap-3">
              <div><Label htmlFor="baixa-data">Data da entrega *</Label><Input id="baixa-data" type="date" max={hoje()} value={data} onChange={(e) => setData(e.target.value)} /></div>
              <div>
                <Label htmlFor="baixa-arquivo">Canhoto (opcional)</Label>
                <input id="baixa-arquivo" ref={fileRef} type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => takeFile(e.target.files?.[0])} />
                <button type="button" onClick={() => fileRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
                  onDrop={(e) => { e.preventDefault(); setOver(false); takeFile(e.dataTransfer.files[0]); }}
                  className={`flex h-16 w-full items-center justify-center gap-2 rounded-md border-2 border-dashed px-3 text-sm ${over ? "border-primary bg-primary/10" : file ? "border-success/60 bg-success/10" : "border-border text-muted-foreground hover:bg-muted"}`}>
                  <FileUp className="h-5 w-5 shrink-0" /><span className="truncate">{file ? file.name : "Arraste a foto ou o PDF aqui, cole (Ctrl+V) ou clique para escolher"}</span>
                </button>
                {file && <button type="button" className="mt-1 text-xs text-muted-foreground underline" onClick={() => setFile(null)}>Remover arquivo</button>}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button ref={confirmRef} className="h-12 flex-1 min-w-[220px] text-base" disabled={busy || !data || data > hoje()} onClick={confirmar}><CheckCircle2 className="h-5 w-5 mr-1" />{busy ? "Registrando…" : "Confirmar entrega (Enter)"}</Button>
              <Button variant="outline" className="h-12 text-destructive-ink" disabled={busy || !emCarga} title={emCarga ? undefined : "Disponível para nota de carga em rota"} onClick={() => setDialog("recusa")}><Ban className="h-4 w-4 mr-1" />Cliente recusou</Button>
              <Button variant="outline" className="h-12" disabled={busy || !emCarga} title={emCarga ? "Voltou sem ser entregue; fica disponível para nova entrega" : "Disponível para nota de carga em rota"} onClick={() => setDialog("retorno")}><Undo2 className="h-4 w-4 mr-1" />Retorno</Button>
            </div>
          </div> : <div className="rounded-md border border-dashed bg-card p-6 text-center text-sm text-muted-foreground">Digite o número da nota acima ou clique em uma nota da lista ao lado. Depois de confirmar, o campo já fica pronto para a próxima.</div>}

          {done.length > 0 && <div className="rounded-md border bg-card">
            <div className="border-b px-3 py-2 text-sm font-semibold">Feitas agora ({done.length})</div>
            <ul className="divide-y text-sm max-h-64 overflow-auto">{done.map((d, i) => <li key={`${d.id}-${i}`} className="flex items-center gap-2 px-3 py-1.5"><CheckCircle2 className="h-4 w-4 shrink-0 text-success-ink" /><b className="font-mono">NF {d.numero}</b><span className="min-w-0 flex-1 truncate">{d.cliente}</span><span className="text-xs text-muted-foreground">{d.resultado}</span></li>)}</ul>
          </div>}
        </div>

        <div className="rounded-md border bg-card overflow-hidden">
          <div className="border-b px-3 py-2 text-sm font-semibold">Notas em rota aguardando baixa</div>
          <div className="max-h-[calc(100vh-220px)] overflow-auto">
            <table className="table-erp">
              <thead><tr><th>NF</th><th>Cliente</th><th>Cidade</th></tr></thead>
              <tbody>
                {groups.map((g) => [
                  <tr key={g.carga.id} className="hover:!bg-transparent"><td colSpan={3} className="!bg-muted/60 font-semibold"><span className="inline-flex items-center gap-2">{g.carga.status === "em_rota" && <LiveDot label="Carga em rota" />}<CargaLink id={g.carga.id} numero={g.carga.numero} /><span className="font-normal text-muted-foreground">{g.carga.motoristas?.nome ?? "—"} · {g.notas.length} nota(s) sem baixa</span></span></td></tr>,
                  ...g.notas.map((n) => <tr key={n.id} className={`cursor-pointer ${nota?.id === n.id ? "!bg-primary/10" : ""}`} title="Clique para dar baixa nesta nota" onClick={() => pick(n)}><td className="font-mono font-semibold">{n.numero}</td><td title={n.cliente}>{alias(n.cliente, n.cnpj_destinatario)}</td><td>{n.cidade}</td></tr>),
                ])}
                {groups.length === 0 && <tr><td colSpan={3} className="py-8 text-center text-muted-foreground">{isPending ? "Carregando…" : "Nenhuma nota em rota aguardando baixa"}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      {nota && dialog === "recusa" && <RecusaDialog nota={nota} cargaNumero={nota.cargas?.numero} onClose={() => setDialog(null)} onDone={() => closed("Recusada")} />}
      {nota && dialog === "retorno" && <RetornoNotaDialog carga={nota.cargas} nota={nota} onClose={() => setDialog(null)} onDone={() => closed("Retorno")} />}
    </div>
  );
}
