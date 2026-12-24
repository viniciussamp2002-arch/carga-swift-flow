import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Barcode, Download, FileText, FileCode, Loader2, Search, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { AccessKeyInput } from "./AccessKeyInput";
import { obterMeuDanfe } from "@/lib/meudanfe.functions";
import { danfeSearchAction, isNfeAccessKey, normalizeAccessKey } from "@/lib/meudanfe";
import { parseNFeXml } from "@/lib/xml-parser";
import { useAuth } from "@/hooks/useAuth";
import * as XLSX from "xlsx";
import { accessKeyTemplate, readAccessKeySheet, lookupAccessKeys, missingKeys, waitingKeys, replaceResults, type KeyBatchResult } from "@/lib/access-key-sheet";
import { BarcodeBatchScanner } from "./BarcodeBatchScanner";
import { mergeKeys } from "@/lib/barcode-batch";

type Props = { allowGrouping?: boolean; startScan?: boolean; initialKey?: string; onImport?: (files: File[], agrupado?: boolean) => Promise<void>; label?: string; className?: string };
export function MeuDanfeButton({ initialKey = "", onImport, label = "MeuDANFE · XML / PDF", className = "" }: Props) {
  const [open, setOpen] = useState(false);
  return <><Button variant="outline" size="sm" className={className} onClick={() => setOpen(true)}><FileText className="size-4" />{label}</Button>
    <MeuDanfeDialog open={open} onOpenChange={setOpen} initialKey={initialKey} {...(onImport ? { onImport } : {})} /></>;
}
/** Same window without its own button, for screens that open it from a menu. */
export function MeuDanfeDialog({ open, onOpenChange, initialKey = "", onImport, allowGrouping = false, startScan = false }: Pick<Props, "initialKey" | "onImport" | "allowGrouping" | "startScan"> & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [batchBusy, setBatchBusy] = useState(false);
  return <><Dialog open={open} onOpenChange={next => { if (!batchBusy) onOpenChange(next); }}><DialogContent className="max-w-3xl max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>MeuDANFE</DialogTitle><DialogDescription>NF-e por chave de acesso</DialogDescription></DialogHeader>
      {open && <MeuDanfeBody startScan={startScan} allowGrouping={allowGrouping} onBatchBusy={setBatchBusy} initialKey={initialKey} {...(onImport ? { onImport } : {})} />}
    </DialogContent></Dialog></>;
}
function MeuDanfeBody({ initialKey = "", onImport, onBatchBusy, allowGrouping, startScan = false }: Pick<Props, "initialKey" | "onImport" | "allowGrouping" | "startScan"> & { onBatchBusy: (busy: boolean) => void }) {
  const get = useServerFn(obterMeuDanfe);
  const { canWrite } = useAuth();
  const [key, setKey] = useState(initialKey);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [requested, setRequested] = useState(false);
  const [xml, setXml] = useState("");
  const [pdf, setPdf] = useState<Blob | null>(null);
  const [pdfUrl, setPdfUrl] = useState("");
  const [cooldown, setCooldown] = useState(false);
  useEffect(() => { if (!pdf) { setPdfUrl(""); return; } const url = URL.createObjectURL(pdf); setPdfUrl(url); return () => URL.revokeObjectURL(url); }, [pdf]);
  useEffect(() => { if (!cooldown) return; const t = setTimeout(() => setCooldown(false), 2000); return () => clearTimeout(t); }, [cooldown]);
  function change(v: string) { setKey(v); setXml(""); setPdf(null); setError(""); setRequested(false); }
  async function load(format: "xml" | "da", requestSearch = false) {
    const access = normalizeAccessKey(key);
    if (!isNfeAccessKey(access)) { setError("Informe uma chave de NF-e válida de 44 dígitos"); return; }
    setBusy(format); setError("");
    try {
      const result = await get({ data: { key: access, format, requestSearch } });
      if (!result.ok) { setError(result.message); if (result.status === 202 || (requestSearch && result.status === 404)) setRequested(true); return; }
      if (requestSearch) setRequested(true);
      if (format === "xml") {
        const parsed = parseNFeXml(result.content);
        if ("error" in parsed || parsed.chave_nfe !== access) throw new Error("XML inválido ou chave diferente da solicitada");
        setXml(result.content);
      } else {
        const bytes = Uint8Array.from(atob(result.content), c => c.charCodeAt(0));
        setPdf(new Blob([bytes], { type: "application/pdf" }));
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível consultar o MeuDANFE"); }
    finally { setBusy(""); setCooldown(true); }
  }
  function download(blob: Blob, extension: string) {
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `${normalizeAccessKey(key)}.${extension}`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const parsed = xml ? parseNFeXml(xml) : null;
  const searchAction = danfeSearchAction(key, !!xml, requested, canWrite);
  return <div className="space-y-3">
    {onImport && canWrite && <AccessKeyBatch startScan={startScan} allowGrouping={allowGrouping ?? false} onImport={onImport} lookup={get} onBusy={onBatchBusy} />}
    <Label htmlFor="meudanfe-key">Chave de acesso da NF-e</Label>
    <fieldset disabled={!!busy}><AccessKeyInput id="meudanfe-key" value={key} onChange={change} /></fieldset>
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" disabled={!!busy || cooldown} onClick={() => void load("xml")}><FileCode className="size-4" />Obter XML</Button>
      <Button variant="outline" disabled={!!busy || cooldown} onClick={() => void load("da")}><FileText className="size-4" />Ver PDF</Button>
      {busy && <Loader2 className="size-5 animate-spin self-center" />}
    </div>
    {error && <p role="alert" className="text-sm text-destructive-ink">{error}</p>}
    {searchAction === "request" && <div className="border-t pt-3 space-y-2"><p className="text-sm text-muted-foreground">Se o XML não estiver disponível, solicite a consulta. Ela pode custar R$ 0,03 na sua conta MeuDANFE e só será solicitada ao clicar no botão abaixo.</p><Button disabled={!!busy || cooldown} onClick={() => void load("xml", true)}><Search className="size-4" />Solicitar consulta no MeuDANFE</Button></div>}
    {searchAction === "verify" && <div className="border-t pt-3 space-y-2"><p role="status" className="text-sm text-muted-foreground">Consulta solicitada. Aguarde alguns segundos e verifique novamente, sem solicitar uma nova busca paga.</p><Button variant="outline" disabled={!!busy || cooldown} onClick={() => void load("xml")}><Search className="size-4" />Verificar novamente</Button></div>}
    {parsed && !("error" in parsed) && <section className="border-t pt-3 space-y-2"><p className="text-sm"><b>NF {parsed.numero}</b> · {parsed.fornecedor}<br />{parsed.cliente} · {parsed.cidade}/{parsed.uf}</p><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => download(new Blob([xml], { type: "application/xml" }), "xml")}><Download className="size-4" />Baixar XML</Button>{onImport && <Button disabled={!!busy} onClick={async () => { setBusy("import"); try { await onImport([new File([xml], `${normalizeAccessKey(key)}.xml`, { type: "application/xml" })]); } catch (e) { toast.error(e instanceof Error ? e.message : "Importação não concluída"); } finally { setBusy(""); } }}><Upload className="size-4" />Importar esta nota</Button>}</div></section>}
    {pdfUrl && <section className="border-t pt-3 space-y-2"><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => { if (pdf) download(pdf, "pdf"); }}><Download className="size-4" />Baixar PDF</Button><Button variant="outline" onClick={() => window.open(pdfUrl, "_blank", "noopener,noreferrer")}><FileText className="size-4" />Abrir PDF</Button></div><iframe title="DANFE em PDF" src={pdfUrl} className="w-full h-[50dvh] border rounded-md" /></section>}
  </div>;
}


function AccessKeyBatch({ onImport, lookup, onBusy, allowGrouping, startScan }: {
  allowGrouping: boolean;
  startScan: boolean;
  onImport: NonNullable<Props["onImport"]>;
  lookup: (options: { data: { key: string; format: "xml"; requestSearch: boolean } }) => Promise<{ ok: true; content: string } | { ok: false; message: string; status?: number }>;
  onBusy: (busy: boolean) => void;
}) {
  const [keys, setKeys] = useState<string[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [duplicates, setDuplicates] = useState(0);
  const [results, setResults] = useState<KeyBatchResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [grouped, setGrouped] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [scanning, setScanning] = useState(startScan);
  const [total, setTotal] = useState(0);
  const files = results.flatMap(r => r.content ? [new File([r.content], `${r.key}.xml`, { type: "application/xml" })] : []);
  function lock(value: boolean) { setBusy(value); onBusy(value); }
  function exportTemplate() {
    const bytes = XLSX.write(accessKeyTemplate(), { bookType: "xlsx", type: "array" });
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = document.createElement("a"); a.href = url; a.download = "modelo-chaves-nfe.xlsx";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  async function read(file: File) {
    lock(true); setResults([]); setKeys([]); setErrors([]); setDuplicates(0); setSubmitted(false);
    try {
      const parsed = readAccessKeySheet(XLSX.read(await file.arrayBuffer(), { type: "array" }));
      setKeys(parsed.keys); setErrors(parsed.errors); setDuplicates(parsed.duplicates);
    } catch (e) { setErrors([e instanceof Error ? e.message : "Não foi possível ler a planilha"]); }
    finally { lock(false); }
  }
  /** Camera readings join the keys already listed and are searched at once; nothing is imported yet. */
  function scanned(read: string[]) {
    setScanning(false);
    const next = mergeKeys(keys, read);
    setKeys(next); setErrors([]);
    void search(next);
  }
  function validate(content: string, key: string) {
    const parsed = parseNFeXml(content);
    if ("error" in parsed || parsed.chave_nfe !== key) throw new Error("XML inválido ou chave diferente da solicitada");
  }
  async function search(list: string[] = keys) {
    lock(true); setResults([]); setSubmitted(false); setTotal(list.length);
    try {
      await lookupAccessKeys(list, key => lookup({ data: { key, format: "xml", requestSearch: false } }), validate, setResults);
    } finally { lock(false); }
  }
  /** Consults again only the given keys. The paid search runs solely from the user's click, once per missing key. */
  async function retry(targets: string[], requestSearch: boolean) {
    if (!targets.length) return;
    lock(true);
    try {
      await lookupAccessKeys(targets, key => lookup({ data: { key, format: "xml", requestSearch } }), validate, partial => setResults(previous => replaceResults(previous, partial)));
    } finally { lock(false); }
  }
  const missing = missingKeys(results), waiting = waitingKeys(results);
  return <section className="rounded-md border p-3 space-y-3">
    <h3 className="font-medium text-sm">Importar várias notas de uma vez</h3>
    <Button size="sm" disabled={busy || submitted} onClick={() => setScanning(true)}><Barcode className="size-4" />Ler códigos de barras pela câmera</Button>
    {scanning && <BarcodeBatchScanner onCancel={() => setScanning(false)} onDone={scanned} />}
    <p className="text-xs text-muted-foreground">Pela câmera, leia o código de barras de cada DANFE, uma depois da outra. Ou baixe o modelo, cole uma chave por linha como Texto e carregue a planilha preenchida. A busca consulta os XMLs disponíveis no MeuDANFE; para as notas que faltarem aparece o botão de solicitar a consulta (R$ 0,03 por nota).</p>
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" disabled={busy} onClick={exportTemplate}><Download className="size-4" />Exportar planilha modelo</Button>
      <div className="min-w-0 flex-1"><Label htmlFor="meudanfe-sheet">Importar planilha de chaves</Label><input id="meudanfe-sheet" type="file" accept=".xlsx,.xls" disabled={busy} className="block w-full text-xs mt-1" onChange={e => { const file = e.target.files?.[0]; if (file) void read(file); e.target.value = ""; }} /></div>
    </div>
    {keys.length > 0 && <p className="text-xs">{keys.length} chave(s) válida(s){duplicates > 0 ? ` · ${duplicates} repetida(s) ignorada(s)` : ""}</p>}
    {errors.length > 0 && <div role="alert" className="max-h-32 overflow-auto text-xs text-destructive-ink"><p>Corrija a planilha antes de buscar:</p>{errors.map((error, i) => <p key={i}>{error}</p>)}</div>}
    {allowGrouping && <fieldset disabled={busy || submitted} className="flex flex-wrap gap-3 text-xs"><legend className="mb-1 font-medium">Forma de importação</legend>
      <label className="flex items-center gap-1"><input type="radio" name="meudanfe-group" checked={!grouped} onChange={() => setGrouped(false)} />Individual</label>
      <label className="flex items-center gap-1"><input type="radio" name="meudanfe-group" checked={grouped} onChange={() => setGrouped(true)} />Agrupado por cliente</label>
    </fieldset>}
    <p className="text-xs text-muted-foreground">{allowGrouping ? "Agrupado reúne somente notas do mesmo cliente neste lote, sem juntar os registros fiscais." : "Neste portal as notas são importadas individualmente. Para agrupar, use Notas ou Cargas de Entrada."}</p>
    <Button size="sm" variant="outline" disabled={busy || !keys.length || !!errors.length || submitted} onClick={() => void search()}>{busy && <Loader2 className="size-4 animate-spin" />}Buscar XMLs das chaves</Button>
    {results.length > 0 && <div className="space-y-2"><p role="status" className="text-xs">{results.length}/{total} consultada(s) · {files.length} XML(s) disponível(is) · {results.filter(r => r.error).length} com falha</p>
      <div className="max-h-40 overflow-auto text-xs space-y-1">{results.map(r => <p key={r.key} className="break-all"><span className="font-mono">{r.key}</span> — {r.error ?? "XML disponível"}</p>)}</div>
      {missing.length > 0 && !submitted && <div className="rounded-md border border-dashed p-2 space-y-2">
        <p className="text-xs text-muted-foreground">{missing.length} nota(s) ainda não disponível(is) na sua conta MeuDANFE. Solicitar a consulta pode custar R$ 0,03 por nota.</p>
        <Button size="sm" disabled={busy} onClick={() => void retry(missing, true)}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}Solicitar consulta no MeuDANFE ({missing.length})</Button>
      </div>}
      {waiting.length > 0 && !submitted && <div className="rounded-md border border-dashed p-2 space-y-2">
        <p className="text-xs text-muted-foreground">{waiting.length} consulta(s) solicitada(s) e ainda em andamento. Aguarde alguns segundos e verifique de novo, sem novo custo.</p>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void retry(waiting, false)}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}Verificar novamente ({waiting.length})</Button>
      </div>}
      <Button size="sm" disabled={busy || !files.length || submitted} onClick={async () => { lock(true); try { await onImport(files, grouped); setSubmitted(true); } catch (e) { toast.error(e instanceof Error ? e.message : "Importação não concluída"); } finally { lock(false); } }}><Upload className="size-4" />Importar {files.length} nota(s){grouped ? " agrupadas" : " individualmente"}</Button>
      {submitted && <p className="text-xs">Lote encaminhado à importação. Confira o resultado de notas importadas e recusadas na tela.</p>}
    </div>}
  </section>;
}
