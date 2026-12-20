import { pageHead } from "@/lib/page-head";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowLeft, Ban, Camera, CheckCircle2, CloudOff, FileWarning, Loader2, Monitor, Plus, Receipt, Search, Trash2, Undo2, WifiOff, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useSupplierNames } from "@/hooks/useSupplierNames";
import { useClientAliases } from "@/hooks/useClientAliases";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { queueAdd, queueList, queueRemove, type QueuedProof } from "@/lib/proof-queue";
import { lerDocumentoEscritorio } from "@/lib/office-documents.functions";
import { deliveryBlock, exactNumberPick, FULL_SYSTEM_FLAG, receiptFormError, resolveDeliveryNote, resolveOriginNote, resolveReceiptNotes, RECEIPT_STATUS, type OfficeCandidate, type OfficeReading } from "@/lib/office-mobile";
import { parseMoneyBR } from "@/lib/finance-summary";
import { fmtBRL, fmtDateTime } from "@/lib/format";
import { AccessKeyInput } from "@/components/AccessKeyInput";
import { PhotoAdjust } from "@/components/PhotoAdjust";
import { DocumentCamera } from "@/components/DocumentCamera";
import { MeuDanfeButton } from "@/components/MeuDanfe";
import { importarXmlDeposito } from "@/lib/nfe-import";
import { REFUSAL_REASONS } from "@/lib/refusal";
import { canReturnNote } from "@/lib/load-delivery-progress";

export const Route = createFileRoute("/_authenticated/portal-escritorio")({
  head: () => pageHead("Portal Mobile do Escritório", "Canhotos, devoluções e recibos de descarga enviados pelo celular."),
  component: OfficePortal,
});

type Kind = "canhoto" | "devolucao" | "recibo";
type Page = { id: string; blob: Blob; url: string; path?: string };
type Note = Omit<OfficeCandidate, "cargas"> & Record<string, any>;
type Flow = { kind: Kind; docId: string; pages: Page[]; step: "form" | "done"; reading: OfficeReading; candidates: Note[]; readError: string | null; preNotes?: Note[]; enviando?: boolean; lendo?: boolean; doneText?: string; offerReceipt?: Note | null };

const KIND_LABEL: Record<Kind, string> = { canhoto: "Canhoto de Entrega", devolucao: "Nota de Devolução ou Recusa", recibo: "Recibo de Descarga" };
const NOTE_FIELDS = "id,numero,serie,chave_nfe,chaves_agrupadas,numeros_agrupados,cliente,cnpj_destinatario,fornecedor,cnpj_emissor,cidade,uf,status,recebida,carga_id,cargas:carga_id(numero,status,situacao,placa,motoristas:motorista_id(nome),veiculos:veiculo_id(placa))";
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza" }).format(new Date());
const validDate = (v?: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && v <= hoje() ? v : null);

function OfficePortal() {
  const { user, canWrite } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const read = useServerFn(lerDocumentoEscritorio);
  const fileRef = useRef<HTMLInputElement>(null);
  const [online, setOnline] = useState(true);
  const [local, setLocal] = useState<QueuedProof[]>([]);
  const [capture, setCapture] = useState<{ kind: Kind; docId: string; file?: File; url?: string; preNotes?: Note[]; cropped?: boolean } | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [flow, setFlow] = useState<Flow | null>(null);
  const [busy, setBusy] = useState("");
  const [zoom, setZoom] = useState<string | null>(null);

  const { data: me } = useQuery({ queryKey: ["office-me", user?.id], enabled: !!user, queryFn: async () => (await supabase.from("profiles").select("nome").eq("id", user?.id ?? "").maybeSingle()).data });
  const { data: sent = [] } = useQuery({
    queryKey: ["office-portal-history", user?.id], enabled: !!user && canWrite, refetchInterval: 60000,
    queryFn: async () => {
      const [docs, recs, fotos] = await Promise.all([
        supabase.from("comprovantes").select("id,tipo_documento,status,triagem,capturado_em,notas_fiscais:nota_id(numero),documento_vinculos(notas_fiscais(numero))").eq("user_id", user?.id ?? "").like("storage_path", "escritorio/%").order("capturado_em", { ascending: false }).limit(30),
        supabase.from("recibos_descarga_cliente").select("id,numero,valor,situacao,cancelado,created_at,recibo_descarga_cliente_notas(notas_fiscais(numero))").eq("created_by", user?.id ?? "").order("created_at", { ascending: false }).limit(30),
        supabase.from("recibo_descarga_fotos").select("id,recibo_id,descartado,created_at").eq("created_by", user?.id ?? "").order("created_at", { ascending: false }).limit(30),
      ]);
      if (docs.error) throw docs.error; if (recs.error) throw recs.error; if (fotos.error) throw fotos.error;
      const a = (docs.data as any[]).map((d) => ({ id: d.id, tipo: d.tipo_documento === "canhoto" ? "Canhoto de entrega" : d.tipo_documento === "recusa" ? "Documento de recusa" : "Nota de devolução", nf: d.notas_fiscais?.numero ?? (d.documento_vinculos ?? []).map((v: any) => v.notas_fiscais?.numero).filter(Boolean).join(", "), quando: d.capturado_em, situacao: d.tipo_documento === "canhoto" ? (d.status === "aprovado" ? "Entrega confirmada" : "Em processamento") : d.triagem === "analisado" ? "Tratado" : "Pendente de tratamento", ok: d.tipo_documento === "canhoto" ? d.status === "aprovado" : d.triagem === "analisado" }));
      const b = (recs.data as any[]).map((r) => ({ id: r.id, tipo: `Recibo de descarga nº ${r.numero} · ${fmtBRL(Number(r.valor))}`, nf: (r.recibo_descarga_cliente_notas ?? []).map((v: any) => v.notas_fiscais?.numero).filter(Boolean).join(", "), quando: r.created_at, situacao: r.cancelado ? "Cancelado" : `Registrado · ${RECEIPT_STATUS[r.situacao] ?? r.situacao}`, ok: !r.cancelado }));
      const c = fotos.data.filter((f) => !f.recibo_id).map((f) => ({ id: f.id, tipo: "Foto de recibo de descarga", nf: "", quando: f.created_at, situacao: f.descartado ? "Descartada" : "Pendente de atribuição no computador", ok: false }));
      return [...a, ...b, ...c].sort((x, y) => String(y.quando).localeCompare(String(x.quando))).slice(0, 40);
    },
  });

  const refreshLocal = useCallback(async () => { if (user) setLocal((await queueList(user.id)).filter((i) => !!i.kind)); }, [user]);
  useEffect(() => {
    setOnline(navigator.onLine); refreshLocal();
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    navigator.storage?.persist?.().catch(() => {});
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, [refreshLocal]);

  const closeFlow = () => { flow?.pages.forEach((p) => URL.revokeObjectURL(p.url)); setFlow(null); refreshLocal(); };
  const start = (kind: Kind, preNotes?: Note[]) => {
    setCapture({ kind, docId: crypto.randomUUID(), ...(preNotes ? { preNotes } : {}) });
    if (kind === "canhoto") setCameraOpen(true);
    else setTimeout(() => fileRef.current?.click(), 0);
  };
  const addPage = () => { if (flow) { setCapture({ kind: flow.kind, docId: flow.docId }); setTimeout(() => fileRef.current?.click(), 0); } };

  function onFile(file: File | undefined) {
    if (fileRef.current) fileRef.current.value = "";
    if (!file || !capture) { setCapture(null); return; }
    if (!file.type.startsWith("image/")) { toast.error("Envie apenas fotografias"); return; }
    if (file.size > 12 * 1024 * 1024) { toast.error("Fotografia acima de 12 MB"); return; }
    setCapture({ ...capture, file, url: URL.createObjectURL(file) });
  }

  /** Uploads every page still only on the phone; a page counts as sent only when storage accepted it. */
  async function uploadPages(pages: Page[]): Promise<Page[]> {
    const out: Page[] = [];
    for (const p of pages) {
      if (p.path) { out.push(p); continue; }
      const path = `escritorio/${user?.id}/${p.id}.jpg`;
      const up = await supabase.storage.from("comprovantes").upload(path, p.blob, { contentType: p.blob.type || "image/jpeg", upsert: false });
      if (up.error && !/exists|duplicate/i.test(up.error.message)) throw new Error("Falha ao enviar a fotografia — ela continua guardada no celular");
      out.push({ ...p, path });
    }
    return out;
  }

  async function openDocument(kind: Kind, docId: string, pages: Page[], preNotes?: Note[]) {
    const base: Flow = { kind, docId, pages, step: "form", reading: {}, candidates: preNotes ?? [], readError: null, ...(preNotes ? { preNotes } : {}) };
    if (!navigator.onLine) {
      toast.info("Sem conexão: a fotografia ficou guardada no celular. Conclua o envio quando a internet voltar.");
      pages.forEach((p) => URL.revokeObjectURL(p.url)); setFlow(null); await refreshLocal(); return;
    }
    if (kind === "canhoto") {
      // The delivery form opens at once: typing the note never waits for the upload or the automatic reading.
      setFlow({ ...base, enviando: true, lendo: true });
      const patch = (p: Partial<Flow>) => setFlow((f) => (f && f.docId === docId && f.step === "form" ? { ...f, ...p } : f));
      let uploaded: Page[];
      try { uploaded = await uploadPages(pages); patch({ pages: uploaded, enviando: false }); }
      catch (e: any) { toast.error(e.message ?? "Falha no envio"); patch({ enviando: false, lendo: false }); return; }
      const path = uploaded[0]?.path;
      if (!path) { patch({ lendo: false }); return; }
      try {
        const r = await read({ data: { path, finalidade: kind } });
        const parsed = JSON.parse(r.json) as { leitura: OfficeReading; candidatos: Note[] };
        patch({ reading: parsed.leitura, readError: r.erro, candidates: [...(preNotes ?? []), ...parsed.candidatos.filter((c) => !(preNotes ?? []).some((x) => x.id === c.id))], lendo: false });
      } catch { patch({ readError: "Leitura automática indisponível — pesquise a nota manualmente", lendo: false }); }
      return;
    }
    setFlow(base); setBusy("Enviando e lendo o documento…");
    try {
      const uploaded = await uploadPages(pages);
      const first = uploaded[0];
      let reading: OfficeReading = {}, candidates: Note[] = preNotes ?? [], readError: string | null = null;
      if (first?.path) {
        try {
          const r = await read({ data: { path: first.path, finalidade: kind } });
          const parsed = JSON.parse(r.json) as { leitura: OfficeReading; candidatos: Note[] };
          reading = parsed.leitura; readError = r.erro;
          candidates = [...candidates, ...parsed.candidatos.filter((c) => !candidates.some((x) => x.id === c.id))];
        } catch { readError = "Leitura automática indisponível — pesquise a nota manualmente"; }
      }
      setFlow({ ...base, pages: uploaded, reading, candidates, readError });
    } catch (e: any) { toast.error(e.message ?? "Falha no envio"); setFlow(base); }
    finally { setBusy(""); }
  }

  /** Queues the live-guide crop directly, or the adjusted photo from native-camera document flows. */
  async function usePhoto(blob: Blob, photo = capture) {
    if (!photo?.file || !photo.url || !user) return;
    let url = photo.url;
    if (blob !== photo.file) { URL.revokeObjectURL(url); url = URL.createObjectURL(blob); }
    const page: Page = { id: crypto.randomUUID(), blob, url };
    try { await queueAdd({ id: page.id, userId: user.id, blob: page.blob, capturedAt: new Date().toISOString(), tries: 0, kind: photo.kind, group: photo.docId }); }
    catch { toast.error("Sem espaço no celular para guardar a fotografia"); return; }
    const { kind, docId, preNotes } = photo;
    setCapture(null);
    if (flow && flow.docId === docId) {
      // extra page of a return/refusal document
      setBusy("Enviando a página…");
      try { const pages = navigator.onLine ? await uploadPages([...flow.pages, page]) : [...flow.pages, page]; setFlow({ ...flow, pages }); }
      catch (e: any) { toast.error(e.message); setFlow({ ...flow, pages: [...flow.pages, page] }); }
      finally { setBusy(""); }
      return;
    }
    await openDocument(kind, docId, [page], preNotes);
  }

  async function resume(group: string) {
    const items = local.filter((i) => (i.group ?? i.id) === group).sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
    const first = items[0]; if (!first?.kind) return;
    await openDocument(first.kind, group, items.map((i) => ({ id: i.id, blob: i.blob, url: URL.createObjectURL(i.blob) })));
  }
  async function discard(group: string) {
    if (!window.confirm("Descartar este documento que ainda não foi enviado?")) return;
    for (const i of local.filter((x) => (x.group ?? x.id) === group)) await queueRemove(i.id);
    await refreshLocal();
  }
  async function finish(text: string, offerReceipt?: Note | null) {
    if (!flow) return;
    for (const p of flow.pages) await queueRemove(p.id).catch(() => {});
    await refreshLocal(); qc.invalidateQueries();
    setFlow({ ...flow, step: "done", doneText: text, offerReceipt: offerReceipt ?? null });
  }

  if (!canWrite) return <div className="max-w-md mx-auto p-4 text-sm bg-card border rounded-md">O Portal Mobile é destinado aos funcionários do escritório com permissão de operação.</div>;
  const groups = [...new Map(local.map((i) => [i.group ?? i.id, i])).values()];

  return (
    <div className="max-w-md mx-auto space-y-4 pb-10">
      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
      {cameraOpen && capture && <DocumentCamera
        onCapture={(file) => {
          setCameraOpen(false);
          const photo = { ...capture, file, url: URL.createObjectURL(file), cropped: true };
          setCapture(photo);
          // Already cropped by the live guide: queue and open the note form directly.
          void usePhoto(file, photo);
        }}
        onCancel={() => { setCameraOpen(false); setCapture(null); }}
        onNative={() => { setCameraOpen(false); setTimeout(() => fileRef.current?.click(), 0); }} />}
      {zoom && <div className="fixed inset-0 z-50 bg-black/90 overflow-auto" role="dialog" aria-label="Fotografia ampliada"><Button size="icon" variant="secondary" className="fixed top-3 right-3 h-12 w-12" onClick={() => setZoom(null)} aria-label="Fechar ampliação"><X className="h-6 w-6" /></Button><img src={zoom} alt="Documento ampliado" className="max-w-none w-[200%]" /></div>}

      {capture?.url && capture.cropped ? (
        <section className="space-y-3">
          <h1 className="text-lg font-bold text-primary">Canhoto de Entrega</h1>
          <img src={capture.url} alt="Canhoto recortado" className="w-full rounded-md border" />
          <p className="text-sm">Se a foto não avançou, libere espaço no celular e tente novamente.</p>
          <Button className="w-full h-12" onClick={() => { if (capture.file) void usePhoto(capture.file); }}>Tentar guardar a foto novamente</Button>
          <Button variant="outline" className="w-full h-12" onClick={() => { URL.revokeObjectURL(capture.url ?? ""); setCapture(null); }}>Descartar foto</Button>
        </section>
      ) : capture?.url ? (
        <section className="space-y-3">
          <h1 className="text-lg font-bold text-primary">{KIND_LABEL[capture.kind]}</h1>
          <PhotoAdjust key={capture.url} file={capture.file ?? new File([], "foto.jpg")} onUse={(blob) => void usePhoto(blob)}
            onRetake={() => {
              URL.revokeObjectURL(capture.url ?? "");
              setCapture({ kind: capture.kind, docId: capture.docId, ...(capture.preNotes ? { preNotes: capture.preNotes } : {}) });
              if (capture.kind === "canhoto") setCameraOpen(true);
              else setTimeout(() => fileRef.current?.click(), 0);
            }}
            onCancel={() => { URL.revokeObjectURL(capture.url ?? ""); setCapture(null); }} />
        </section>
      ) : flow ? (
        <section className="space-y-3">
          {flow.step !== "done" && <button type="button" className="text-sm text-muted-foreground flex items-center gap-1 h-10" onClick={closeFlow}><ArrowLeft className="h-4 w-4" />Sair (a foto continua guardada)</button>}
          <h1 className="text-lg font-bold text-primary">{KIND_LABEL[flow.kind]}</h1>
          {busy ? <div className="rounded-md border bg-card p-6 text-center text-sm"><Loader2 className="h-6 w-6 animate-spin mx-auto mb-2" />{busy}</div>
            : flow.step === "done" ? <Done flow={flow} onHome={closeFlow} onReceipt={(n) => { closeFlow(); start("recibo", [n]); }} />
            : flow.kind === "canhoto" ? <DeliveryForm flow={flow} onZoom={setZoom} onDone={finish} />
            : flow.kind === "devolucao" ? <ReturnForm flow={flow} onZoom={setZoom} onAddPage={addPage} onDone={finish} uploadPages={uploadPages} setFlow={setFlow} />
            : <ReceiptForm flow={flow} onZoom={setZoom} onDone={finish} />}
        </section>
      ) : (
        <>
          <header className="text-center pt-2">
            <div className="text-2xl font-extrabold tracking-wide text-primary">TRANSMERIDA</div>
            <div className="mx-auto mt-1 h-[3px] w-16 bg-brand-accent" />
            <p className="mt-2 text-xs text-muted-foreground">Portal Mobile do Escritório</p>
            <p className="text-base font-semibold">{me?.nome || user?.email}</p>
            {!online && <p className="mt-1 text-xs flex items-center justify-center gap-1 text-destructive-ink"><WifiOff className="h-3 w-3" />Sem internet — as fotografias ficam guardadas no celular</p>}
          </header>
          <div className="grid gap-3">
            <Button className="h-20 text-lg justify-start px-5" onClick={() => start("canhoto")}><Camera className="!size-7 mr-2" />Canhoto de Entrega</Button>
            <Button variant="outline" className="h-20 text-lg justify-start px-5 border-2" onClick={() => start("devolucao")}><Undo2 className="!size-7 mr-2" />Nota de Devolução ou Recusa</Button>
            <Button variant="outline" className="h-20 text-lg justify-start px-5 border-2" onClick={() => start("recibo")}><Receipt className="!size-7 mr-2" />Recibo de Descarga</Button>
          </div>
          <MeuDanfeButton className="w-full h-14 text-base" label="NF-e · Código de barras / XML / PDF" onImport={async files => {
            if (!user) return;
            const result = await importarXmlDeposito(files, user.id);
            if (!result.imported) throw new Error(result.errors[0] ?? "Nenhuma nota importada");
            toast.success(`${result.imported} nota(s) importada(s) no depósito`); qc.invalidateQueries();
          }} />
          {groups.length > 0 && <div className="rounded-md border border-warning/50 bg-warning/10 p-3 space-y-2">
            <h2 className="text-sm font-semibold flex items-center gap-1"><CloudOff className="h-4 w-4" />Aguardando envio ({groups.length})</h2>
            <p className="text-xs text-muted-foreground">Guardados neste celular. Nada foi registrado no sistema ainda.</p>
            {groups.map((g) => { const id = g.group ?? g.id; return <div key={id} className="flex items-center gap-2 text-sm"><div className="min-w-0 flex-1"><div className="font-medium truncate">{KIND_LABEL[g.kind ?? "canhoto"]}</div><div className="text-xs text-muted-foreground">{fmtDateTime(g.capturedAt)}</div></div><Button size="sm" className="h-11" disabled={!online} onClick={() => resume(id)}>Concluir</Button><Button size="icon" variant="ghost" className="h-11 w-11" aria-label="Descartar documento não enviado" onClick={() => discard(id)}><Trash2 className="h-4 w-4" /></Button></div>; })}
          </div>}
          <div>
            <h2 className="text-sm font-semibold mb-2">Histórico de documentos enviados</h2>
            <ul className="divide-y rounded-md border bg-card">
              {sent.map((h) => <li key={h.id} className="p-3 text-sm"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="font-medium truncate">{h.tipo}</div><div className="text-xs text-muted-foreground">{h.nf ? `NF ${h.nf} · ` : "Sem nota vinculada · "}{fmtDateTime(h.quando)}</div></div><span className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-medium ${h.ok ? "bg-success/15 text-success-ink" : "bg-warning/20 text-warning-tint-foreground"}`}>{h.situacao}</span></div></li>)}
              {!sent.length && <li className="p-4 text-sm text-muted-foreground text-center">Nenhum documento enviado por você ainda.</li>}
            </ul>
          </div>
          <Button variant="ghost" className="w-full h-12" onClick={() => { sessionStorage.setItem(FULL_SYSTEM_FLAG, "1"); navigate({ to: "/dashboard" }); }}><Monitor className="h-4 w-4" />Acessar o sistema completo</Button>
        </>
      )}
    </div>
  );
}

function Photo({ page, onZoom, label }: { page: Page | undefined; onZoom: (u: string) => void; label: string }) {
  if (!page) return null;
  return <button type="button" onClick={() => onZoom(page.url)} className="block" aria-label={`Ampliar ${label}`}><img src={page.url} alt={label} className="h-28 w-full object-cover rounded-md border bg-muted" /></button>;
}

function NoteCard({ n, onClear }: { n: Note; onClear?: () => void }) {
  const supplierName = useSupplierNames(); const alias = useClientAliases();
  const row = (k: string, v: any) => <div><div className="text-[11px] text-muted-foreground">{k}</div><div className="font-semibold break-words">{v || "—"}</div></div>;
  return <div className="rounded-md border bg-card p-3 text-sm grid grid-cols-2 gap-2">
    {row("Nota fiscal", <span className="font-mono text-base">{n.numero}</span>)}
    {row("Cidade", [n.cidade, n.uf].filter(Boolean).join(" / "))}
    <div className="col-span-2">{row("Cliente", alias(n.cliente, n.cnpj_destinatario))}</div>
    <div className="col-span-2">{row("Fornecedor", supplierName(n.fornecedor, n.cnpj_emissor))}</div>
    {row("Carga", n.cargas?.numero ? `#${n.cargas.numero}` : "Sem carga")}
    {row("Motorista / veículo", [n.cargas?.motoristas?.nome, n.cargas?.veiculos?.placa ?? n.cargas?.placa].filter(Boolean).join(" · ") || "Não informados")}
    {onClear && <Button variant="outline" className="col-span-2 h-11" onClick={onClear}>Não é esta nota — pesquisar outra</Button>}
  </div>;
}

function NoteSearch({ onPick, exclude = [], onTyping }: { onPick: (n: Note) => void; exclude?: string[]; onTyping?: () => void }) {
  const supplierName = useSupplierNames();
  const [q, setQ] = useState(""); const [rows, setRows] = useState<Note[] | null>(null); const [busy, setBusy] = useState(false);
  async function run(scanned?: string) {
    const term = (scanned ?? q).trim().replace(/[,()%*\\]/g, " ").trim(); if (term.length < 2) { toast.error("Digite ao menos 2 caracteres"); return; }
    setBusy(true);
    const digits = term.replace(/\D/g, "");
    let query = supabase.from("notas_fiscais").select(NOTE_FIELDS).limit(50);
    query = digits.length === 44 ? query.eq("chave_nfe", digits) : /^\d+$/.test(term) ? query.ilike("numero", `%${term.replace(/^0+/, "")}%`) : query.ilike("fornecedor", `%${term}%`).neq("status", "entregue");
    const r = await query.order("numero");
    setBusy(false);
    if (r.error) { toast.error("Não foi possível pesquisar"); return; }
    const found = (r.data as unknown as Note[]).filter((n) => !exclude.includes(n.id));
    // Typing the exact number goes straight to the note when it is the only one with that number (never when the list was cut).
    const sole = scanned && found.length === 1 ? (found[0] ?? null) : (r.data.length < 50 ? exactNumberPick(term, found) : null);
    if (sole) { onPick(sole); setRows(null); setQ(""); } else setRows(found);
  }
  return <div className="space-y-2">
    <Label htmlFor="office-note-search">Pesquisar nota (número, fornecedor ou chave de acesso)</Label>
    <div className="flex gap-2"><div className="flex-1 min-w-0"><AccessKeyInput id="office-note-search" placeholder="Número, fornecedor ou chave" value={q} onChange={(v) => { setQ(v); onTyping?.(); }} onRead={key => void run(key)} onEnter={() => void run()} /></div><Button className="h-12 w-12" size="icon" onClick={() => void run()} disabled={busy} aria-label="Pesquisar">{busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Search className="h-5 w-5" />}</Button></div>
    {rows && <ul className="divide-y rounded-md border bg-card max-h-72 overflow-auto">
      {rows.map((n) => <li key={n.id}><button type="button" className="w-full text-left p-3 text-sm hover:bg-muted" onClick={() => { onPick(n); setRows(null); setQ(""); }}><div className="font-semibold">NF {n.numero}{n.status === "entregue" ? " · já entregue" : ""}</div><div className="text-xs text-muted-foreground">{supplierName(n.fornecedor, n.cnpj_emissor)} · {n.cliente} · {n.cidade}</div></button></li>)}
      {!rows.length && <li className="p-3 text-sm text-muted-foreground">Nenhuma nota encontrada.</li>}
    </ul>}
  </div>;
}

function DeliveryForm({ flow, onZoom, onDone }: { flow: Flow; onZoom: (u: string) => void; onDone: (text: string, offerReceipt?: Note | null) => void }) {
  const auto = resolveDeliveryNote(flow.reading, flow.candidates);
  const autoNote = flow.candidates.find((c) => c.id === auto.nota_id) ?? null;
  const [note, setNote] = useState<Note | null>(autoNote);
  // The automatic reading fills the note only while the employee has not typed or chosen one.
  const touched = useRef(false);
  const autoId = autoNote?.id;
  useEffect(() => { if (autoNote && !touched.current) setNote(autoNote); }, [autoId]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (n: Note | null) => { touched.current = true; setNote(n); };
  const [data, setData] = useState(hoje()); const [obs, setObs] = useState(""); const [recibo, setRecibo] = useState(false); const [busy, setBusy] = useState(false);
  const block = note ? deliveryBlock(note) : null;
  const path = flow.pages[0]?.path;
  // Refusal instead of delivery: only for a note that is on the road; the photo goes along as evidence.
  const [recusando, setRecusando] = useState(false); const [motivo, setMotivo] = useState(""); const [refatura, setRefatura] = useState(false);
  const podeRecusar = !!note?.cargas && canReturnNote(note.cargas as { status: string; situacao: string }, note);
  async function recusar() {
    if (!note || !motivo) return;
    setBusy(true);
    const { error } = await supabase.rpc("recusar_nota_carga", { _nota: note.id, _motivo: motivo, _obs: obs.trim(), _refatura: refatura, ...(path ? { _path: path } : {}) });
    setBusy(false);
    if (error) { toast.error(error.message || "Recusa não registrada"); return; }
    onDone(`NF ${note.numero} registrada como recusada${refatura ? " e aguardando refatura" : ""}. Não conta como entrega; a refatura é registrada pelo computador.`);
  }
  async function confirmar() {
    if (!note || block || !path || !data) return;
    setBusy(true);
    const { error } = await supabase.rpc("baixa_direta_entrega", { _nota: note.id, _data: data, _path: path, _obs: obs.trim() });
    setBusy(false);
    if (error) { toast.error(error.message || "Baixa não concluída"); return; }
    onDone(`Entrega da NF ${note.numero} confirmada e registrada no sistema.`, recibo ? note : null);
  }
  return <div className="space-y-3">
    <Photo page={flow.pages[0]} onZoom={onZoom} label="canhoto fotografado" />
    {!path && !flow.enviando && <p className="text-sm text-destructive-ink">A fotografia ainda não foi enviada. Saia e conclua pelo início quando houver conexão.</p>}
    {note ? <>
      <p className="text-xs text-muted-foreground">{note.id === autoId ? "Nota identificada automaticamente — confira antes de confirmar." : "Nota escolhida por você."}</p>
      <NoteCard n={note} onClear={() => pick(null)} />
      {autoNote && note.id !== autoId && <div className="rounded-md border border-warning/50 bg-warning/10 p-3 text-sm space-y-2"><p className="flex gap-2"><FileWarning className="h-4 w-4 shrink-0 mt-0.5" />A leitura automática da foto encontrou a NF {autoNote.numero}, diferente da que você escolheu. Confira o canhoto.</p><Button variant="outline" className="h-11 w-full" onClick={() => pick(autoNote)}>Usar a NF {autoNote.numero}</Button></div>}
    </> : <>
      {flow.lendo ? <div className="rounded-md border bg-card p-3 text-sm flex gap-2" role="status"><Loader2 className="h-4 w-4 shrink-0 mt-0.5 animate-spin" /><span>Digite o número da nota para dar baixa agora. A leitura automática da foto continua procurando.</span></div>
        : autoNote ? <div className="rounded-md border bg-card p-3 text-sm space-y-2"><p>A leitura automática encontrou a NF {autoNote.numero}.</p><Button variant="outline" className="h-11 w-full" onClick={() => pick(autoNote)}>Usar a NF {autoNote.numero}</Button></div>
        : <div className="rounded-md border border-warning/50 bg-warning/10 p-3 text-sm flex gap-2"><FileWarning className="h-4 w-4 shrink-0 mt-0.5" /><span>{flow.readError ?? auto.motivo ?? "Não foi possível identificar a nota com segurança."} Pesquise a nota abaixo.</span></div>}
      <NoteSearch onPick={pick} onTyping={() => { touched.current = true; }} />
    </>}
    {block && <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive-ink">{block}</p>}
    <div><Label htmlFor="office-delivery-date">Data efetiva da entrega *</Label><Input id="office-delivery-date" type="date" className="h-12 text-base" max={hoje()} value={data} onChange={(e) => setData(e.target.value)} /></div>
    <div><Label htmlFor="office-delivery-obs">Observação (opcional)</Label><Textarea id="office-delivery-obs" rows={2} className="text-base" value={obs} onChange={(e) => setObs(e.target.value)} /></div>
    <label className="flex items-center gap-3 rounded-md border bg-card p-3 text-sm"><input type="checkbox" className="h-5 w-5" checked={recibo} onChange={(e) => setRecibo(e.target.checked)} />Esta entrega possui recibo de descarga</label>
    {recusando ? <div className="rounded-md border-2 border-destructive/50 bg-destructive/5 p-3 space-y-3">
      <p className="text-sm font-semibold">O cliente recusou a NF {note?.numero} e a mercadoria voltou</p>
      <div className="grid gap-2" role="radiogroup" aria-label="Motivo da recusa">{REFUSAL_REASONS.map((m) => <Button key={m} type="button" role="radio" aria-checked={motivo === m} variant={motivo === m ? "default" : "outline"} className="h-11 justify-start" onClick={() => setMotivo(m)}>{m}</Button>)}</div>
      <label className="flex items-center gap-3 rounded-md border bg-card p-3 text-sm"><input type="checkbox" className="h-5 w-5" checked={refatura} onChange={(e) => setRefatura(e.target.checked)} />Vai ser refaturada (aguardar nova nota)</label>
      <Button variant="destructive" className="w-full h-14 text-lg" disabled={!motivo || busy || !!flow.enviando} onClick={recusar}>{busy || flow.enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : <Ban className="h-5 w-5" />}{flow.enviando ? "Enviando a foto…" : "Confirmar recusa"}</Button>
      <Button variant="outline" className="w-full h-11" disabled={busy} onClick={() => setRecusando(false)}>Voltar para a baixa de entrega</Button>
    </div> : <>
      <Button className="w-full h-14 text-lg" disabled={!note || !!block || !path || !data || data > hoje() || busy} onClick={confirmar}>{busy || flow.enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : <CheckCircle2 className="h-5 w-5" />}{flow.enviando ? "Enviando a foto…" : "Confirmar baixa"}</Button>
      {podeRecusar && <Button variant="outline" className="w-full h-12 text-destructive-ink border-2" disabled={busy} onClick={() => setRecusando(true)}><Ban className="h-5 w-5" />Cliente recusou — mercadoria voltou</Button>}
    </>}
  </div>;
}

function ReturnForm({ flow, onZoom, onAddPage, onDone, uploadPages, setFlow }: { flow: Flow; onZoom: (u: string) => void; onAddPage: () => void; onDone: (text: string) => void; uploadPages: (p: Page[]) => Promise<Page[]>; setFlow: (f: Flow) => void }) {
  const originId = resolveOriginNote(flow.reading, flow.candidates);
  const [tipo, setTipo] = useState<"devolucao" | "recusa">(flow.reading.tipo === "recusa" ? "recusa" : "devolucao");
  const [origin, setOrigin] = useState<Note | null>(() => flow.candidates.find((c) => c.id === originId) ?? null);
  const [searching, setSearching] = useState(false); const [obs, setObs] = useState(""); const [busy, setBusy] = useState(false);
  async function enviar() {
    setBusy(true);
    try {
      const pages = await uploadPages(flow.pages); setFlow({ ...flow, pages });
      const { error } = await supabase.rpc("registrar_documento_escritorio", { _id: flow.docId, _tipo: tipo, _paths: pages.map((p) => p.path ?? ""), _obs: obs.trim(), ...(origin ? { _nota: origin.id } : {}), _leitura: flow.reading as any });
      if (error) throw error;
      onDone(`${tipo === "devolucao" ? "Nota de devolução" : "Documento de recusa"} enviado. Situação: pendente de tratamento — produtos, quantidades e motivos serão concluídos pelo computador. Nenhum estoque ou valor foi alterado.`);
    } catch (e: any) { toast.error(e.message ?? "Envio não concluído"); } finally { setBusy(false); }
  }
  return <div className="space-y-3">
    <div className="grid grid-cols-3 gap-2">{flow.pages.map((p, i) => <Photo key={p.id} page={p} onZoom={onZoom} label={`página ${i + 1}`} />)}<button type="button" onClick={onAddPage} className="h-28 rounded-md border-2 border-dashed flex flex-col items-center justify-center text-xs text-muted-foreground gap-1"><Plus className="h-5 w-5" />Adicionar página</button></div>
    <div className="grid grid-cols-2 gap-2">{(["devolucao", "recusa"] as const).map((t) => <Button key={t} variant={tipo === t ? "default" : "outline"} className="h-12" onClick={() => setTipo(t)}>{t === "devolucao" ? "Nota de devolução" : "Recusa"}</Button>)}</div>
    <div className="text-sm">
      <div className="text-xs text-muted-foreground mb-1">Nota fiscal de origem {flow.reading.numero ? `· documento lido: NF ${flow.reading.numero}` : ""}</div>
      {origin ? <NoteCard n={origin} onClear={() => { setOrigin(null); setSearching(true); }} /> : searching ? <NoteSearch onPick={(n) => { setOrigin(n); setSearching(false); }} /> : <div className="rounded-md border bg-card p-3 space-y-2"><p>{flow.readError ?? "Nota de origem não identificada com segurança."} Você pode enviar assim mesmo; o vínculo é feito no tratamento.</p><Button variant="outline" className="h-11 w-full" onClick={() => setSearching(true)}>Pesquisar nota de origem</Button></div>}
    </div>
    <div><Label htmlFor="office-return-obs">Observação (opcional)</Label><Textarea id="office-return-obs" rows={2} className="text-base" value={obs} onChange={(e) => setObs(e.target.value)} /></div>
    <Button className="w-full h-14 text-lg" disabled={busy} onClick={enviar}>{busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <CheckCircle2 className="h-5 w-5" />}Confirmar envio</Button>
  </div>;
}

function ReceiptForm({ flow, onZoom, onDone }: { flow: Flow; onZoom: (u: string) => void; onDone: (text: string) => void }) {
  const [notes, setNotes] = useState<Note[]>(() => { const ids = new Set([...(flow.preNotes ?? []).map((n) => n.id), ...resolveReceiptNotes(flow.reading, flow.candidates)]); return flow.candidates.filter((c) => ids.has(c.id)); });
  const [cliente, setCliente] = useState(() => flow.reading.cliente || flow.preNotes?.[0]?.cliente || "");
  const [valor, setValor] = useState(() => (flow.reading.valor && flow.reading.valor > 0 ? flow.reading.valor.toFixed(2).replace(".", ",") : ""));
  const [data, setData] = useState(() => validDate(flow.reading.data) ?? hoje());
  const [situacao, setSituacao] = useState("nao_cobrado"); const [obs, setObs] = useState(""); const [busy, setBusy] = useState(false);
  const path = flow.pages[0]?.path;
  const numero = parseMoneyBR(valor);
  const err = receiptFormError({ valor: numero, data, hoje: hoje() });
  async function salvar() {
    if (err) { toast.error(err); return; }
    if (!path) { toast.error("A fotografia ainda não foi enviada"); return; }
    setBusy(true);
    const { error } = await supabase.rpc("registrar_recibo_descarga_cliente", { _id: flow.docId, _dados: { cliente: cliente.trim() || notes[0]?.cliente || "", valor: numero, data_descarga: data, situacao, observacao: obs.trim(), comprovante_path: path, notas: notes.map((n) => n.id), leitura: flow.reading } as any });
    setBusy(false);
    if (error) { toast.error(error.message || "Recibo não registrado"); return; }
    onDone(`Recibo de descarga de ${fmtBRL(numero)} registrado${notes.length ? ` para ${notes.length} nota(s)` : ""}. Um único valor, mesmo com várias notas.`);
  }
  /** Photo only: no note and no amount; the office assigns it on the computer, so nothing reaches finance yet. */
  async function soFoto() {
    if (!path) { toast.error("A fotografia ainda não foi enviada"); return; }
    setBusy(true);
    const { error } = await supabase.rpc("enviar_foto_recibo_descarga", { _id: flow.docId, _path: path, _obs: obs.trim(), _leitura: flow.reading as any });
    setBusy(false);
    if (error) { toast.error(error.message || "Foto não enviada"); return; }
    onDone("Foto do recibo enviada. Situação: pendente de atribuição — a nota e o valor serão informados pelo computador, em Recibos de Descarga. Nenhum valor foi lançado.");
  }
  return <div className="space-y-3">
    <Photo page={flow.pages[0]} onZoom={onZoom} label="recibo fotografado" />
    {flow.readError && <p className="rounded-md border border-warning/50 bg-warning/10 p-3 text-sm">{flow.readError}</p>}
    <Button className="w-full h-14 text-base" disabled={busy || !path} onClick={soFoto}>{busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <CheckCircle2 className="h-5 w-5" />}Enviar só a foto — atribuir no computador</Button>
    <p className="text-xs text-muted-foreground">Ou preencha abaixo para registrar o recibo completo agora. Campos preenchidos pela leitura automática quando possível — confira e corrija.</p>
    <div><Label htmlFor="office-receipt-client">Cliente</Label><Input id="office-receipt-client" className="h-12 text-base" value={cliente} onChange={(e) => setCliente(e.target.value)} /></div>
    <div className="grid grid-cols-2 gap-3">
      <div><Label htmlFor="office-receipt-value">Valor da descarga (R$) *</Label><Input id="office-receipt-value" className="h-12 text-base" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} /></div>
      <div><Label htmlFor="office-receipt-date">Data da descarga *</Label><Input id="office-receipt-date" type="date" className="h-12 text-base" max={hoje()} value={data} onChange={(e) => setData(e.target.value)} /></div>
    </div>
    <div><Label htmlFor="office-receipt-status">Situação da cobrança</Label><select id="office-receipt-status" className="h-12 w-full rounded-md border bg-background px-3 text-base" value={situacao} onChange={(e) => setSituacao(e.target.value)}>{Object.entries(RECEIPT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
    <div className="space-y-2">
      <div className="text-sm font-medium">Notas fiscais vinculadas ({notes.length})</div>
      {notes.map((n) => <div key={n.id} className="flex items-center gap-2 rounded-md border bg-card p-2 text-sm"><div className="min-w-0 flex-1"><b>NF {n.numero}</b><div className="text-xs text-muted-foreground truncate">{n.cliente} · {n.cidade}</div></div><Button size="icon" variant="ghost" className="h-11 w-11" aria-label={`Remover NF ${n.numero}`} onClick={() => setNotes(notes.filter((x) => x.id !== n.id))}><X className="h-4 w-4" /></Button></div>)}
      <NoteSearch exclude={notes.map((n) => n.id)} onPick={(n) => setNotes([...notes, n])} />
    </div>
    <div><Label htmlFor="office-receipt-obs">Observação (opcional)</Label><Textarea id="office-receipt-obs" rows={2} className="text-base" value={obs} onChange={(e) => setObs(e.target.value)} /></div>
    <Button variant="outline" className="w-full h-14 text-lg border-2" disabled={busy || !path} onClick={salvar}>{busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <CheckCircle2 className="h-5 w-5" />}Registrar recibo</Button>
  </div>;
}

function Done({ flow, onHome, onReceipt }: { flow: Flow; onHome: () => void; onReceipt: (n: Note) => void }) {
  return <div className="rounded-md border border-success/40 bg-success/10 p-5 text-center space-y-3">
    <CheckCircle2 className="h-10 w-10 text-success-ink mx-auto" />
    <p className="text-sm font-medium">{flow.doneText}</p>
    {flow.offerReceipt && <Button className="w-full h-14 text-base" onClick={() => onReceipt(flow.offerReceipt as Note)}><Receipt className="h-5 w-5" />Fotografar o recibo de descarga</Button>}
    <Button variant={flow.offerReceipt ? "outline" : "default"} className="w-full h-14 text-base" onClick={onHome}>Voltar ao início</Button>
  </div>;
}
