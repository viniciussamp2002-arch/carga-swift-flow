import { useEffect, useRef, useState, type PointerEvent } from "react";
import { CheckCircle2, Loader2, Maximize, RotateCcw, RotateCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FULL_QUAD, isConvexQuad, isFullQuad, rotateQuadCw, scanSize, warpQuad, type Quad } from "@/lib/photo-scan";

const MAX_SIDE = 2400;
const CORNERS = ["superior esquerdo", "superior direito", "inferior direito", "inferior esquerdo"];
const START: Quad = [{ x: 0.04, y: 0.04 }, { x: 0.96, y: 0.04 }, { x: 0.96, y: 0.96 }, { x: 0.04, y: 0.96 }];

/**
 * Scanner-style step right after a photo is taken: quarter-turn rotation and four draggable corners.
 * Only the picture changes; `onUse` receives the adjusted JPEG (or the untouched file when nothing was changed).
 */
export function PhotoAdjust({ file, onUse, onRetake, onCancel, retakeLabel = "Refazer" }: { file: File; onUse: (blob: Blob) => void; onRetake: () => void; onCancel: () => void; retakeLabel?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [quad, setQuad] = useState<Quad>(START);
  const [turned, setTurned] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    createImageBitmap(file, { imageOrientation: "from-image" }).then((bmp) => {
      const c = canvas.current; if (!alive || !c) return;
      const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext("2d")?.drawImage(bmp, 0, 0, c.width, c.height);
      bmp.close(); setSize({ w: c.width, h: c.height });
    }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [file]);

  function rotate() {
    const c = canvas.current; if (!c || !size) return;
    const tmp = document.createElement("canvas"); tmp.width = c.height; tmp.height = c.width;
    const t = tmp.getContext("2d"); if (!t) return;
    t.translate(tmp.width, 0); t.rotate(Math.PI / 2); t.drawImage(c, 0, 0);
    c.width = tmp.width; c.height = tmp.height; c.getContext("2d")?.drawImage(tmp, 0, 0);
    setSize({ w: c.width, h: c.height }); setQuad(rotateQuadCw(quad)); setTurned(true);
  }
  function drag(i: number, e: PointerEvent) {
    const r = box.current?.getBoundingClientRect(); if (!r || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const p = { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
    setQuad((q) => q.map((old, j) => (j === i ? p : old)) as Quad);
  }
  const valid = isConvexQuad(quad);

  async function use() {
    const c = canvas.current;
    if (failed || !c || !size) { onUse(file); return; }
    const full = isFullQuad(quad);
    if (full && !turned) { onUse(file); return; }
    setBusy(true);
    try {
      let out = c;
      if (!full) {
        const ctx = c.getContext("2d"); if (!ctx) throw new Error("canvas");
        const dim = scanSize(quad, c.width, c.height);
        const data = warpQuad(ctx.getImageData(0, 0, c.width, c.height), quad, dim.width, dim.height);
        out = document.createElement("canvas"); out.width = dim.width; out.height = dim.height;
        out.getContext("2d")?.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, dim.width, dim.height), 0, 0);
      }
      const blob = await new Promise<Blob | null>((ok) => out.toBlob(ok, "image/jpeg", 0.9));
      if (!blob) throw new Error("blob");
      onUse(blob);
    } catch { toast.error("Não foi possível ajustar a foto — tente novamente ou refaça a foto"); }
    finally { setBusy(false); }
  }

  const pts = quad.map((p) => `${p.x} ${p.y}`);
  return <div className="space-y-3">
    <p className="text-sm text-muted-foreground">{failed ? "Confira se a fotografia está nítida e completa." : "Gire a foto e arraste os quatro cantos até as bordas do documento. Só a área marcada será gravada."}</p>
    <div className="rounded-md border bg-muted p-4">
      <div ref={box} className="relative mx-auto touch-none select-none" style={size ? { aspectRatio: `${size.w} / ${size.h}`, width: `min(100%, calc(52vh * ${size.w / size.h}))` } : { height: "40vh" }}>
        <canvas ref={canvas} aria-label="Documento fotografado" className={`block h-full w-full ${size ? "" : "invisible"}`} />
        {!size && !failed && <Loader2 className="absolute inset-0 m-auto h-6 w-6 animate-spin text-muted-foreground" />}
        {failed && <p className="absolute inset-0 flex items-center justify-center text-center text-sm text-muted-foreground">Este celular não permite ajustar a foto aqui. Ela será usada como foi tirada.</p>}
        {size && <>
          <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
            <path d={`M0 0H1V1H0Z M${pts.join(" L")} Z`} fillRule="evenodd" className="fill-black/50" />
            <path d={`M${pts.join(" L")} Z`} fill="none" strokeWidth={2} vectorEffect="non-scaling-stroke" className={valid ? "stroke-brand-accent" : "stroke-destructive"} />
          </svg>
          {quad.map((p, i) => <button key={i} type="button" aria-label={`Canto ${CORNERS[i]}`}
            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={(e) => drag(i, e)}
            className="absolute flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center touch-none cursor-grab active:cursor-grabbing"
            style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}><span className="h-6 w-6 rounded-full border-[3px] border-background bg-brand-accent shadow-md" /></button>)}
        </>}
      </div>
    </div>
    {!valid && <p className="text-sm text-destructive-ink">Os cantos estão cruzados. Arraste-os para formar a área do documento.</p>}
    {!failed && <div className="grid grid-cols-2 gap-3">
      <Button variant="outline" className="h-12 text-base" disabled={!size || busy} onClick={rotate}><RotateCw className="h-5 w-5" />Girar</Button>
      <Button variant="outline" className="h-12 text-base" disabled={!size || busy} onClick={() => setQuad(FULL_QUAD)}><Maximize className="h-5 w-5" />Foto inteira</Button>
    </div>}
    <div className="grid grid-cols-2 gap-3">
      <Button variant="outline" className="h-14 text-base" disabled={busy} onClick={onRetake}><RotateCcw className="h-5 w-5" />{retakeLabel}</Button>
      <Button className="h-14 text-base" disabled={busy || (!failed && (!size || !valid))} onClick={() => void use()}>{busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <CheckCircle2 className="h-5 w-5" />}Usar esta foto</Button>
    </div>
    <Button variant="ghost" className="w-full h-12" disabled={busy} onClick={onCancel}>Cancelar</Button>
  </div>;
}
