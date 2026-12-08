import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download, FileText, FileCode, Loader2, Search, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { AccessKeyInput } from "./AccessKeyInput";
import { obterMeuDanfe } from "@/lib/meudanfe.functions";
import { isNfeAccessKey, normalizeAccessKey } from "@/lib/meudanfe";
import { parseNFeXml } from "@/lib/xml-parser";
import { useAuth } from "@/hooks/useAuth";

type Props = { initialKey?: string; onImport?: (files: File[]) => Promise<void>; label?: string; className?: string };
export function MeuDanfeButton({ initialKey = "", onImport, label = "MeuDANFE · XML / PDF", className = "" }: Props) {
  const [open, setOpen] = useState(false);
  return <><Button variant="outline" size="sm" className={className} onClick={() => setOpen(true)}><FileText className="size-4" />{label}</Button>
    <MeuDanfeDialog open={open} onOpenChange={setOpen} initialKey={initialKey} {...(onImport ? { onImport } : {})} /></>;
}
/** Same window without its own button, for screens that open it from a menu. */
export function MeuDanfeDialog({ open, onOpenChange, initialKey = "", onImport }: Pick<Props, "initialKey" | "onImport"> & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return <><Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-w-3xl max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>MeuDANFE</DialogTitle><DialogDescription>NF-e por chave de acesso</DialogDescription></DialogHeader>
      {open && <MeuDanfeBody initialKey={initialKey} {...(onImport ? { onImport } : {})} />}
    </DialogContent></Dialog></>;
}
function MeuDanfeBody({ initialKey = "", onImport }: Pick<Props, "initialKey" | "onImport">) {
  const get = useServerFn(obterMeuDanfe);
  const { canWrite } = useAuth();
  const [key, setKey] = useState(initialKey);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);
  const [requested, setRequested] = useState(false);
  const [xml, setXml] = useState("");
  const [pdf, setPdf] = useState<Blob | null>(null);
  const [pdfUrl, setPdfUrl] = useState("");
  const [cooldown, setCooldown] = useState(false);
  useEffect(() => { if (!pdf) { setPdfUrl(""); return; } const url = URL.createObjectURL(pdf); setPdfUrl(url); return () => URL.revokeObjectURL(url); }, [pdf]);
  useEffect(() => { if (!cooldown) return; const t = setTimeout(() => setCooldown(false), 2000); return () => clearTimeout(t); }, [cooldown]);
  function change(v: string) { setKey(v); setXml(""); setPdf(null); setError(""); setMissing(false); setRequested(false); }
  async function load(format: "xml" | "da", requestSearch = false) {
    const access = normalizeAccessKey(key);
    if (!isNfeAccessKey(access)) { setError("Informe uma chave de NF-e válida de 44 dígitos"); return; }
    setBusy(format); setError(""); setMissing(false);
    try {
      const result = await get({ data: { key: access, format, requestSearch } });
      if (!result.ok) { setError(result.message); setMissing(result.status === 404); if (result.status === 202) setRequested(true); return; }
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
  return <div className="space-y-3">
    <Label htmlFor="meudanfe-key">Chave de acesso da NF-e</Label>
    <AccessKeyInput id="meudanfe-key" value={key} onChange={change} />
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" disabled={!!busy || cooldown} onClick={() => void load("xml")}><FileCode className="size-4" />Obter XML</Button>
      <Button variant="outline" disabled={!!busy || cooldown} onClick={() => void load("da")}><FileText className="size-4" />Ver PDF</Button>
      {busy && <Loader2 className="size-5 animate-spin self-center" />}
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {missing && !requested && canWrite && <div className="border-t pt-3 space-y-2"><p className="text-sm text-muted-foreground">A busca de uma nova NF-e pode custar R$ 0,03 na sua conta MeuDANFE.</p><Button disabled={!!busy || cooldown} onClick={() => void load("xml", true)}><Search className="size-4" />Solicitar busca no MeuDANFE</Button></div>}
    {parsed && !("error" in parsed) && <section className="border-t pt-3 space-y-2"><p className="text-sm"><b>NF {parsed.numero}</b> · {parsed.fornecedor}<br />{parsed.cliente} · {parsed.cidade}/{parsed.uf}</p><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => download(new Blob([xml], { type: "application/xml" }), "xml")}><Download className="size-4" />Baixar XML</Button>{onImport && <Button disabled={!!busy} onClick={async () => { setBusy("import"); try { await onImport([new File([xml], `${normalizeAccessKey(key)}.xml`, { type: "application/xml" })]); } catch (e) { toast.error(e instanceof Error ? e.message : "Importação não concluída"); } finally { setBusy(""); } }}><Upload className="size-4" />Importar esta nota</Button>}</div></section>}
    {pdfUrl && <section className="border-t pt-3 space-y-2"><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => { if (pdf) download(pdf, "pdf"); }}><Download className="size-4" />Baixar PDF</Button><Button variant="outline" onClick={() => window.open(pdfUrl, "_blank", "noopener,noreferrer")}><FileText className="size-4" />Abrir PDF</Button></div><iframe title="DANFE em PDF" src={pdfUrl} className="w-full h-[50dvh] border rounded-md" /></section>}
  </div>;
}
