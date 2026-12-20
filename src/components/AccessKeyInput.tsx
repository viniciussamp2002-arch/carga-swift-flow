import { useEffect, useRef, useState } from "react";
import { Barcode, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isNfeAccessKey, normalizeAccessKey } from "@/lib/meudanfe";

export function AccessKeyInput({ value, onChange, onRead, onEnter, id = "access-key", placeholder = "Chave de acesso — 44 dígitos" }: { value: string; onChange: (key: string) => void; onRead?: (key: string) => void; onEnter?: () => void; id?: string; placeholder?: string }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const mounted = useRef(true);
  const processing = useRef(false);
  const callbacks = useRef({ onChange, onRead });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { callbacks.current = { onChange, onRead }; }, [onChange, onRead]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  async function readPhoto(file: File | undefined) {
    if (!file || processing.current) return;
    processing.current = true;
    setBusy(true); setError("");
    const url = URL.createObjectURL(file);
    try {
      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
      const reader = new BrowserMultiFormatReader(new Map<import("@zxing/library").DecodeHintType, unknown>([
        [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128]],
        [DecodeHintType.TRY_HARDER, true],
      ]));
      const image = new Image();
      image.src = url;
      await image.decode();
      let key = "";
      const accept = (text: string) => {
        const candidate = normalizeAccessKey(text);
        if (isNfeAccessKey(candidate)) key = candidate;
      };
      try { accept((await reader.decodeFromImageElement(image)).getText()); } catch { /* Try the complete photo at other orientations below. */ }
      // Keep the whole frame and its quiet zones; never crop the barcode's ends.
      const canvas = document.createElement("canvas");
      for (const limit of [Infinity, 2200]) {
        if (key || !mounted.current) break;
        const scale = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight));
        const width = Math.max(1, Math.round(image.naturalWidth * scale));
        const height = Math.max(1, Math.round(image.naturalHeight * scale));
        for (const rotated of [false, true]) {
          if (key) break;
          canvas.width = rotated ? height : width;
          canvas.height = rotated ? width : height;
          const context = canvas.getContext("2d");
          if (!context) continue;
          if (rotated) { context.translate(canvas.width, 0); context.rotate(Math.PI / 2); }
          context.drawImage(image, 0, 0, width, height);
          try { accept(reader.decodeFromCanvas(canvas).getText()); } catch { /* A different orientation or scale may resolve the photo. */ }
          await new Promise<void>(resolve => setTimeout(resolve, 0));
        }
      }
      canvas.width = 0; canvas.height = 0;
      if (!mounted.current) return;
      if (!key) { setError("Não foi possível ler a chave. Tire outra foto nítida, com o código de barras inteiro, ou digite os 44 números."); return; }
      callbacks.current.onChange(key);
      callbacks.current.onRead?.(key);
    } catch {
      if (mounted.current) setError("Não foi possível ler essa foto. Tente novamente com uma foto nítida do código de barras completo.");
    } finally {
      URL.revokeObjectURL(url);
      processing.current = false;
      if (fileRef.current) fileRef.current.value = "";
      if (mounted.current) setBusy(false);
    }
  }

  return <div className="space-y-2">
    <div className="flex gap-2 min-w-0">
      <Input id={id} value={value} onChange={e => onChange(e.target.value)} onKeyDown={e => { if (e.key === "Enter") onEnter?.(); }} placeholder={placeholder} className="min-w-0 flex-1 h-12 font-mono text-sm" />
      <Button type="button" variant="outline" size="icon" className="h-12 w-12 shrink-0" title="Fotografar código de barras" aria-label="Ler código de barras" disabled={busy} onClick={() => { setError(""); fileRef.current?.click(); }}>
        {busy ? <Loader2 className="size-5 animate-spin" /> : <Barcode className="size-5" />}
      </Button>
      <input type="file" ref={fileRef} accept="image/*" capture="environment" className="hidden" aria-label="Foto do código de barras" onChange={e => void readPhoto(e.target.files?.[0])} />
    </div>
    {busy && <p role="status" className="text-sm text-muted-foreground">Lendo código de barras…</p>}
    {error && <p role="alert" className="text-sm text-destructive-ink">{error}</p>}
  </div>;
}
