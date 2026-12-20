import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, FilePlus2, MoreHorizontal, Paperclip, Plus, RotateCcw, Trash2, Hourglass } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useClientAliases } from "@/hooks/useClientAliases";
import { useSupplierNames } from "@/hooks/useSupplierNames";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/StatusBadge";
import { CargaLink, NotaLink } from "@/components/Consulta";
import { fmtBRL, fmtDateTime, fmtKg } from "@/lib/format";
import { canReturnNote } from "@/lib/load-delivery-progress";
import { uploadOfficeFile } from "@/lib/office-delivery";
import { numberVariants } from "@/lib/office-mobile";
import { REFUSAL_REASONS, noteStatusClass, noteStatusLabel, refaturaError, refusalStage, type RefaturaRow } from "@/lib/refusal";

type RefusalNote = { id: string; numero: string; cliente?: string | null; cidade?: string | null; uf?: string | null };

/** Refusal of a note that went out on a load: the note leaves the load and may wait for a new invoice. Never a delivery. */
export function RecusaDialog({ nota, cargaNumero, onClose, onDone }: { nota: RefusalNote; cargaNumero?: string | number | null; onClose: () => void; onDone?: () => void }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [motivo, setMotivo] = useState("");
  const [obs, setObs] = useState("");
  const [refatura, setRefatura] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const mutation = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sessão expirada");
      const path = file ? await uploadOfficeFile(file, user.id, `recusa-${nota.id}`) : undefined;
      const { data, error } = await supabase.rpc("recusar_nota_carga", { _nota: nota.id, _motivo: motivo, _obs: obs.trim(), _refatura: refatura, ...(path ? { _path: path } : {}) });
      if (error) throw error;
      return data as { finalizada?: boolean; carga?: number } | null;
    },
    onSuccess: (data) => {
      toast.success(`NF ${nota.numero} registrada como recusada${refatura ? " — aguardando refatura" : ""}${data?.finalizada ? `; carga #${data.carga} finalizada` : ""}`);
      qc.invalidateQueries();
      onDone?.();
      onClose();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !mutation.isPending) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Nota recusada — NF {nota.numero}</DialogTitle>
          <DialogDescription>O cliente não ficou com a mercadoria e ela voltou. {cargaNumero ? `Na carga #${cargaNumero} a nota fica como Recusada` : "A nota fica como Recusada"}, não conta como entrega e não vai para a cobrança de frete.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          <div className="rounded-md border bg-muted/40 p-2"><b>{nota.cliente}</b>{nota.cidade ? ` · ${nota.cidade}${nota.uf ? `/${nota.uf}` : ""}` : ""}</div>
          <div><Label>Motivo *</Label>
            <Select value={motivo} onValueChange={setMotivo}>
              <SelectTrigger aria-label="Motivo da recusa"><SelectValue placeholder="Selecione o motivo" /></SelectTrigger>
              <SelectContent>{REFUSAL_REASONS.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
            </Select></div>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">O que acontece com a nota?</legend>
            <label className={`flex items-start gap-2 rounded-md border p-2 ${!refatura ? "border-primary bg-primary/5" : "bg-card"}`}><input type="radio" name="recusa-destino" className="mt-1" checked={!refatura} onChange={() => setRefatura(false)} /><span><b>Só registrar a recusa</b><br /><span className="text-xs text-muted-foreground">A mercadoria será devolvida ao fornecedor.</span></span></label>
            <label className={`flex items-start gap-2 rounded-md border p-2 ${refatura ? "border-primary bg-primary/5" : "bg-card"}`}><input type="radio" name="recusa-destino" className="mt-1" checked={refatura} onChange={() => setRefatura(true)} /><span><b>Aguardar refatura</b><br /><span className="text-xs text-muted-foreground">O fornecedor vai emitir nova nota (venceu, mudou de cliente ou foi dividida).</span></span></label>
          </fieldset>
          <div><Label htmlFor="recusa-obs">Observação</Label><Textarea id="recusa-obs" rows={2} value={obs} onChange={(e) => setObs(e.target.value)} /></div>
          <div><Label htmlFor="recusa-anexo">Foto ou PDF da recusa (opcional)</Label><Input id="recusa-anexo" type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={mutation.isPending} onClick={onClose}>Cancelar</Button>
          <Button variant="destructive" disabled={!motivo || mutation.isPending} onClick={() => mutation.mutate()}>{mutation.isPending ? "Registrando…" : "Confirmar recusa"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Row button for a note inside a dispatched load. */
export function RecusaNotaButton({ carga, nota }: { carga: any; nota: any }) {
  const { canWrite } = useAuth();
  const [open, setOpen] = useState(false);
  if (!canWrite || !canReturnNote(carga, nota)) return null;
  return <>
    <Button size="sm" variant="outline" className="h-7 text-xs text-destructive-ink" aria-label={`Registrar recusa da NF ${nota.numero}`} onClick={() => setOpen(true)}><Ban className="h-3.5 w-3.5 mr-1" />Recusada</Button>
    {open && <RecusaDialog nota={nota} cargaNumero={carga.numero} onClose={() => setOpen(false)} />}
  </>;
}

const num = (v: string) => { const t = v.trim(); if (!t) return 0; return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); };
const emptyRow = (): RefaturaRow => ({ numero: "", cliente: "", cnpj_destinatario: "", cidade: "", uf: "", peso: "", valor: "", volumes: "", chave_nfe: "" });

/** New invoice(s) issued for a refused note. The original keeps its number and history; each new note is linked to it. */
export function RefaturaDialog({ nota, onClose }: { nota: any; onClose: () => void }) {
  const qc = useQueryClient();
  const supplierName = useSupplierNames();
  const [rows, setRows] = useState<(RefaturaRow & { key: string; found?: any })[]>(() => [{
    ...emptyRow(), key: crypto.randomUUID(), cliente: nota.cliente ?? "", cnpj_destinatario: nota.cnpj_destinatario ?? "", cidade: nota.cidade ?? "", uf: nota.uf ?? "",
    peso: nota.peso != null ? String(nota.peso).replace(".", ",") : "", valor: nota.valor != null ? String(nota.valor).replace(".", ",") : "", volumes: nota.volumes != null ? String(nota.volumes) : "",
  }]);
  const patch = (key: string, p: Partial<RefaturaRow & { found?: any }>) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...p } : r)));
  // A new invoice already in the system (imported by XML) is linked instead of being typed again.
  const [looking, setLooking] = useState(0);
  async function lookup(key: string, numero: string) {
    const variants = [...new Set([numero.trim(), ...numberVariants([numero])])].filter(Boolean);
    if (!variants.length) return;
    setLooking((n) => n + 1);
    const { data } = await supabase.from("notas_fiscais").select("id,numero,cliente,cidade,uf,status,peso,valor").in("numero", variants).eq("fornecedor", nota.fornecedor).neq("id", nota.id).neq("status", "devolvida").limit(2);
    setLooking((n) => n - 1);
    const hit = data?.length === 1 ? data[0] : null;
    if (hit) patch(key, { id: hit.id, found: hit }); else patch(key, { found: undefined });
  }
  const error = refaturaError(String(nota.numero), rows);
  const badNumber = rows.some((r) => !r.id && [r.peso, r.valor, r.volumes].some((v) => !Number.isFinite(num(v)) || num(v) < 0));
  const mutation = useMutation({
    mutationFn: async () => {
      const novas = rows.map((r) => r.id ? { id: r.id } : { numero: r.numero.trim(), cliente: r.cliente.trim(), cnpj_destinatario: r.cnpj_destinatario, cidade: r.cidade.trim(), uf: r.uf.trim(), peso: num(r.peso), valor: num(r.valor), volumes: Math.round(num(r.volumes)), chave_nfe: r.chave_nfe });
      const { error: e } = await supabase.rpc("refaturar_nota", { _nota: nota.id, _novas: novas });
      if (e) throw e;
    },
    onSuccess: () => { toast.success(`NF ${nota.numero} refaturada em ${rows.length} nota${rows.length === 1 ? "" : "s"}; ${rows.length === 1 ? "a nova nota está disponível" : "as novas notas estão disponíveis"} para entrega`); qc.invalidateQueries(); onClose(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const pesoNovo = rows.reduce((s, r) => s + (r.id ? Number(r.found?.peso ?? 0) : (Number.isFinite(num(r.peso)) ? num(r.peso) : 0)), 0);
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !mutation.isPending) onClose(); }}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-3xl max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Refatura da NF {nota.numero}</DialogTitle>
          <DialogDescription>Informe a nova nota emitida no lugar desta. Se a mercadoria foi dividida em mais de uma nota ou foi para outro cliente, adicione cada nota. A NF {nota.numero} continua guardada com todo o histórico.</DialogDescription>
        </DialogHeader>
        <div className="rounded-md border bg-muted/40 p-2 text-sm grid sm:grid-cols-4 gap-2">
          <div><div className="text-xs text-muted-foreground">Nota original</div><b className="font-mono">{nota.numero}</b></div>
          <div className="sm:col-span-2"><div className="text-xs text-muted-foreground">Cliente / fornecedor</div><b>{nota.cliente}</b> · {supplierName(nota.fornecedor, nota.cnpj_emissor)}</div>
          <div><div className="text-xs text-muted-foreground">Peso / valor</div><b>{fmtKg(nota.peso)}</b> · {fmtBRL(nota.valor)}</div>
        </div>
        <div className="grid gap-3">
          {rows.map((r, i) => (
            <fieldset key={r.key} className="rounded-md border p-3 grid gap-2">
              <legend className="px-1 text-sm font-semibold">Nova nota {i + 1}</legend>
              <div className="grid sm:grid-cols-4 gap-2">
                <div><Label htmlFor={`ref-num-${r.key}`}>Nº da nova NF *</Label><Input id={`ref-num-${r.key}`} value={r.numero} autoFocus={i === rows.length - 1} onChange={(e) => { const { id: _id, found: _found, ...rest } = r; setRows((prev) => prev.map((x) => (x.key === r.key ? { ...rest, numero: e.target.value } : x))); }} onBlur={(e) => void lookup(r.key, e.target.value)} /></div>
                {r.id ? <div className="sm:col-span-3 self-end rounded-md border border-success/40 bg-success/10 p-2 text-sm">Esta nota já está no sistema ({r.found?.cliente} · {r.found?.cidade}). Ela será ligada à refatura, sem cadastrar de novo.</div> : <>
                  <div className="sm:col-span-2"><Label htmlFor={`ref-cli-${r.key}`}>Cliente *</Label><Input id={`ref-cli-${r.key}`} value={r.cliente} onChange={(e) => patch(r.key, { cliente: e.target.value })} /></div>
                  <div><Label htmlFor={`ref-cnpj-${r.key}`}>CNPJ do cliente</Label><Input id={`ref-cnpj-${r.key}`} value={r.cnpj_destinatario} onChange={(e) => patch(r.key, { cnpj_destinatario: e.target.value })} /></div>
                </>}
              </div>
              {!r.id && <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                <div className="col-span-2"><Label htmlFor={`ref-cid-${r.key}`}>Cidade</Label><Input id={`ref-cid-${r.key}`} value={r.cidade} onChange={(e) => patch(r.key, { cidade: e.target.value })} /></div>
                <div><Label htmlFor={`ref-uf-${r.key}`}>UF</Label><Input id={`ref-uf-${r.key}`} maxLength={2} value={r.uf} onChange={(e) => patch(r.key, { uf: e.target.value.toUpperCase() })} /></div>
                <div><Label htmlFor={`ref-peso-${r.key}`}>Peso (kg)</Label><Input id={`ref-peso-${r.key}`} inputMode="decimal" value={r.peso} onChange={(e) => patch(r.key, { peso: e.target.value })} /></div>
                <div><Label htmlFor={`ref-valor-${r.key}`}>Valor (R$)</Label><Input id={`ref-valor-${r.key}`} inputMode="decimal" value={r.valor} onChange={(e) => patch(r.key, { valor: e.target.value })} /></div>
                <div><Label htmlFor={`ref-vol-${r.key}`}>Volumes</Label><Input id={`ref-vol-${r.key}`} inputMode="numeric" value={r.volumes} onChange={(e) => patch(r.key, { volumes: e.target.value })} /></div>
                <div className="col-span-2 sm:col-span-6"><Label htmlFor={`ref-chave-${r.key}`}>Chave de acesso (opcional)</Label><Input id={`ref-chave-${r.key}`} className="font-mono" value={r.chave_nfe} onChange={(e) => patch(r.key, { chave_nfe: e.target.value })} /></div>
              </div>}
              {rows.length > 1 && <div><Button size="sm" variant="ghost" className="h-7 text-xs text-destructive-ink" onClick={() => setRows((prev) => prev.filter((x) => x.key !== r.key))}><Trash2 className="h-3.5 w-3.5 mr-1" />Remover esta nota</Button></div>}
            </fieldset>
          ))}
          <Button variant="outline" size="sm" className="justify-self-start" onClick={() => setRows((prev) => [...prev, { ...emptyRow(), key: crypto.randomUUID() }])}><Plus className="h-4 w-4 mr-1" />Adicionar outra nota (refatura dividida)</Button>
          <p className="text-xs text-muted-foreground">Peso das novas notas: {fmtKg(pesoNovo)} · peso da nota original: {fmtKg(nota.peso)}</p>
          {(error || badNumber) && <p className="text-sm text-destructive-ink" role="alert">{error ?? "Confira peso, valor e volumes: use apenas números"}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={mutation.isPending} onClick={onClose}>Cancelar</Button>
          <Button disabled={!!error || badNumber || looking > 0 || mutation.isPending} onClick={() => mutation.mutate()}>{mutation.isPending ? "Registrando…" : "Confirmar refatura"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const FILTERS = [["todas", "Todas"], ["aguardando", "Aguardando refatura"], ["recusada", "Recusadas"], ["refaturada", "Refaturadas"]] as const;

/** Refused notes with their refatura: the place where the office follows what came back and registers the new invoices. */
export function RefusedNotes() {
  const { canWrite } = useAuth();
  const qc = useQueryClient();
  const alias = useClientAliases();
  const supplierName = useSupplierNames();
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("todas");
  const [search, setSearch] = useState("");
  const [refaturar, setRefaturar] = useState<any | null>(null);
  const [desfazer, setDesfazer] = useState<any | null>(null);
  const [motivo, setMotivo] = useState("");
  useEffect(() => { setMotivo(""); }, [desfazer?.id]);
  const { data, error } = useQuery({
    queryKey: ["notas-recusadas"], enabled: canWrite,
    queryFn: async () => {
      const notes = await supabase.from("notas_fiscais").select("id,numero,cliente,cnpj_destinatario,cidade,uf,peso,valor,volumes,fornecedor,cnpj_emissor,status,refatura,updated_at").eq("status", "devolvida").order("refatura", { ascending: true, nullsFirst: false }).order("updated_at", { ascending: false }).limit(500);
      if (notes.error) throw notes.error;
      const ids = notes.data.map((n) => n.id);
      if (!ids.length) return [];
      // Child rows are read in small batches so the id list never outgrows the request address.
      const recusas: any[] = []; const refs: any[] = [];
      for (let i = 0; i < ids.length; i += 80) {
        const part = ids.slice(i, i + 80);
        const [a, b] = await Promise.all([
          supabase.from("carga_retornos").select("nota_id,motivo,created_at,anexo_path,registrado_por_nome,carga:carga_id(id,numero)").eq("tipo", "recusa").in("nota_id", part).order("created_at", { ascending: false }),
          supabase.from("nota_refaturas").select("nota_origem_id,nova:nota_nova_id(id,numero,cliente,cidade)").in("nota_origem_id", part).order("created_at"),
        ]);
        if (a.error) throw a.error;
        if (b.error) throw b.error;
        recusas.push(...(a.data ?? [])); refs.push(...(b.data ?? []));
      }
      return notes.data.map((n) => ({ ...n, recusa: recusas.find((r) => r.nota_id === n.id) ?? null, novas: refs.filter((r) => r.nota_origem_id === n.id).map((r) => r.nova).filter(Boolean) }));
    },
  });
  const rows = useMemo(() => (data ?? []).filter((n: any) => (filter === "todas" || refusalStage(n) === filter)
    && `${n.numero} ${n.cliente} ${alias(n.cliente, n.cnpj_destinatario)} ${n.fornecedor} ${supplierName(n.fornecedor, n.cnpj_emissor)} ${n.cidade} ${n.novas.map((x: any) => x.numero).join(" ")}`.toLowerCase().includes(search.trim().toLowerCase())), [data, filter, search, alias, supplierName]);
  const count = (k: string) => (data ?? []).filter((n: any) => k === "todas" || refusalStage(n) === k).length;
  const act = useMutation({
    mutationFn: async (run: () => PromiseLike<{ error: { message: string } | null }>) => { const r = await run(); if (r.error) throw new Error(r.error.message); },
    onSuccess: () => { qc.invalidateQueries(); setDesfazer(null); },
    onError: (e: Error) => toast.error(e.message),
  });
  async function abrirAnexo(path: string) {
    const r = await supabase.storage.from("comprovantes").createSignedUrl(path, 300);
    if (r.error || !r.data?.signedUrl) { toast.error("Não foi possível abrir o anexo"); return; }
    window.open(r.data.signedUrl, "_blank", "noopener");
  }
  if (!canWrite) return null;
  return (
    <section className="mb-6" aria-labelledby="recusadas-titulo">
      <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
        <div><h2 id="recusadas-titulo" className="text-base font-semibold">Notas recusadas na entrega</h2><p className="text-xs text-muted-foreground">Notas que saíram na carga e voltaram porque o cliente não ficou com a mercadoria. Aqui você registra a refatura.</p></div>
        <Input aria-label="Pesquisar nota recusada" placeholder="Pesquisar NF, cliente, fornecedor…" className="h-8 w-64" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="mb-2 flex flex-wrap gap-1.5">{FILTERS.map(([k, label]) => <Button key={k} size="sm" variant={filter === k ? "default" : "outline"} className="h-7 text-xs" aria-pressed={filter === k} onClick={() => setFilter(k)}>{label} ({count(k)})</Button>)}</div>
      <div className="bg-card border rounded-md overflow-x-auto">
        <table className="table-erp">
          <thead><tr><th>NF</th><th>Fornecedor</th><th>Cliente</th><th>Cidade</th><th>Carga</th><th>Recusada em</th><th>Motivo</th><th>Situação</th><th>Nova(s) nota(s)</th><th className="w-12 text-right">Ações</th></tr></thead>
          <tbody>
            {rows.map((n: any) => {
              const stage = refusalStage(n);
              return <tr key={n.id}>
                <td className="font-mono"><NotaLink id={n.id} numero={n.numero} /></td>
                <td>{supplierName(n.fornecedor, n.cnpj_emissor)}</td>
                <td title={n.cliente}>{alias(n.cliente, n.cnpj_destinatario)}</td>
                <td>{n.cidade}{n.uf ? `/${n.uf}` : ""}</td>
                <td>{n.recusa?.carga ? <CargaLink id={n.recusa.carga.id} numero={n.recusa.carga.numero} /> : "—"}</td>
                <td>{n.recusa ? fmtDateTime(n.recusa.created_at) : "—"}</td>
                <td className="!whitespace-normal max-w-[260px] text-xs">{n.recusa?.motivo || "—"}</td>
                <td><StatusBadge className={noteStatusClass(n)}>{noteStatusLabel(n)}</StatusBadge></td>
                <td className="!whitespace-normal">{n.novas.length ? <span className="flex flex-wrap gap-x-2">{n.novas.map((x: any) => <span key={x.id} className="font-mono" title={`${x.cliente} · ${x.cidade}`}><NotaLink id={x.id} numero={x.numero} /></span>)}</span> : "—"}</td>
                <td className="text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Ações da NF ${n.numero}`} title="Ações"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setRefaturar(n)}><FilePlus2 className="h-4 w-4" />{stage === "refaturada" ? "Adicionar outra nota da refatura" : "Registrar refatura"}</DropdownMenuItem>
                      {stage === "recusada" && <DropdownMenuItem onSelect={() => act.mutate(() => supabase.rpc("definir_refatura_nota", { _nota: n.id, _aguardando: true }))}><Hourglass className="h-4 w-4" />Marcar como aguardando refatura</DropdownMenuItem>}
                      {stage === "aguardando" && <DropdownMenuItem onSelect={() => act.mutate(() => supabase.rpc("definir_refatura_nota", { _nota: n.id, _aguardando: false }))}><Hourglass className="h-4 w-4" />Não vai mais ser refaturada</DropdownMenuItem>}
                      {n.recusa?.anexo_path && <DropdownMenuItem onSelect={() => void abrirAnexo(n.recusa.anexo_path)}><Paperclip className="h-4 w-4" />Ver foto da recusa</DropdownMenuItem>}
                      {stage !== "refaturada" && <><DropdownMenuSeparator /><DropdownMenuItem className="text-destructive-ink" onSelect={() => setDesfazer(n)}><RotateCcw className="h-4 w-4" />Desfazer recusa</DropdownMenuItem></>}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </td>
              </tr>;
            })}
            {rows.length === 0 && <tr><td colSpan={10} className="py-6 text-center text-muted-foreground">{error ? "Não foi possível carregar as notas recusadas" : "Nenhuma nota recusada"}</td></tr>}
          </tbody>
        </table>
      </div>
      {refaturar && <RefaturaDialog nota={refaturar} onClose={() => setRefaturar(null)} />}
      {desfazer && <Dialog open onOpenChange={(open) => { if (!open && !act.isPending) setDesfazer(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Desfazer recusa da NF {desfazer.numero}?</DialogTitle><DialogDescription>A nota volta a ficar disponível para uma nova entrega. O registro da recusa continua no histórico da nota e da carga.</DialogDescription></DialogHeader>
          <div><Label htmlFor="desfazer-motivo">Motivo *</Label><Textarea id="desfazer-motivo" rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></div>
          <DialogFooter><Button variant="outline" disabled={act.isPending} onClick={() => setDesfazer(null)}>Voltar</Button><Button disabled={!motivo.trim() || act.isPending} onClick={() => act.mutate(() => supabase.rpc("desfazer_recusa_nota", { _nota: desfazer.id, _motivo: motivo }))}>Desfazer recusa</Button></DialogFooter>
        </DialogContent>
      </Dialog>}
    </section>
  );
}
