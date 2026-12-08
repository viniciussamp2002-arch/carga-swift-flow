import { useEffect, useRef, useState } from "react";
import { Barcode, Camera, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { isNfeAccessKey, normalizeAccessKey } from "@/lib/meudanfe";

function BarcodeCamera({ onRead }: { onRead: (key: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    const element = video.current;
    setReady(false); setError("");
    async function start() {
      try {
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
        if (!active || !element) return;
        const reader = new BrowserMultiFormatReader(new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128]]]));
        const controls = await reader.decodeFromConstraints({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } }, element, (result, _error, controls) => {
          if (!active || !result) return;
          const key = normalizeAccessKey(result.getText());
          if (!isNfeAccessKey(key)) { setError("Código lido não é uma chave de NF-e válida de 44 dígitos"); return; }
          controls.stop(); active = false; onRead(key);
        });
        stop = () => controls.stop();
        if (!active) controls.stop(); else setReady(true);
      } catch {
        if (active) setError("Câmera indisponível. Autorize o acesso ou envie uma foto do código de barras");
      }
    }
    void start();
    return () => {
      active = false; stop?.();
      if (element?.srcObject instanceof MediaStream) element.srcObject.getTracks().forEach(t => t.stop());
    };
  }, [attempt, onRead]);
  async function readPhoto(file: File | undefined) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
      const reader = new BrowserMultiFormatReader(new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128]]]));
      const key = normalizeAccessKey((await reader.decodeFromImageUrl(url)).getText());
      if (!isNfeAccessKey(key)) { setError("Código não contém uma chave de NF-e válida"); return; }
      onRead(key);
    } catch { setError("Não foi possível ler. Envie uma foto nítida do código completo"); }
    finally { URL.revokeObjectURL(url); if (fileRef.current) fileRef.current.value = ""; }
  }
  return <div className="space-y-3">
    <div className="relative aspect-video overflow-hidden border rounded-md bg-muted">
      <video ref={video} autoPlay muted playsInline className="h-full w-full object-cover" aria-label="Câmera do leitor de código de barras" />
      <div className="absolute inset-x-6 top-1/3 h-1/3 border-2 border-primary rounded pointer-events-none" />
      {!ready && !error && <Loader2 className="absolute top-1/2 left-1/2 size-6 animate-spin text-primary" />}
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => setAttempt(v => v + 1)}><Camera className="size-4" />Tentar câmera</Button>
      <Button variant="outline" onClick={() => fileRef.current?.click()}><Upload className="size-4" />Foto do código</Button>
      <input type="file" ref={fileRef} accept="image/*" className="hidden" onChange={e => void readPhoto(e.target.files?.[0])} />
    </div>
  </div>;
}
export function AccessKeyInput({ value, onChange, onRead, onEnter, id = "access-key", placeholder = "Chave de acesso — 44 dígitos" }: { value: string; onChange: (key: string) => void; onRead?: (key: string) => void; onEnter?: () => void; id?: string; placeholder?: string }) {
  const [scan, setScan] = useState(false);
  return <>
    <div className="flex gap-2 min-w-0">
      <Input id={id} value={value} onChange={e => onChange(e.target.value)} onKeyDown={e => { if (e.key === "Enter") onEnter?.(); }} placeholder={placeholder} className="min-w-0 flex-1 h-12 font-mono text-sm" />
      <Button type="button" variant="outline" size="icon" className="h-12 w-12 shrink-0" title="Ler código de barras" aria-label="Ler código de barras" onClick={() => setScan(true)}><Barcode className="size-5" /></Button>
    </div>
    <Dialog open={scan} onOpenChange={setScan}><DialogContent className="max-w-lg"><DialogHeader><DialogTitle>Ler código de barras</DialogTitle><DialogDescription>Código de barras da NF-e</DialogDescription></DialogHeader>
      {scan && <BarcodeCamera onRead={key => { onChange(key); setScan(false); onRead?.(key); }} />}
    </DialogContent></Dialog>
  </>;
}
