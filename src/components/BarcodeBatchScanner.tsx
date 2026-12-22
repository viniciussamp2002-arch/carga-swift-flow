import { useEffect, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Check, ChevronDown, ChevronUp, Loader2, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cameraCrop } from "@/lib/camera-crop";
import { continuousCameraFocus, nativeCode128Detector } from "@/lib/barcode-camera";
import { keyNoteNumber, scanRead, type LastScan } from "@/lib/barcode-batch";

type Notice = { kind: "added" | "duplicate"; text: string } | null;

function beep() {
  try {
    navigator.vibrate?.(80);
    const Ctx = window.AudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.value = 1040; gain.gain.value = 0.08;
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.12);
    osc.onended = () => { void ctx.close(); };
  } catch { /* Sound and vibration are optional feedback. */ }
}

/**
 * Keeps the camera open and accumulates DANFE access keys, one barcode after another.
 * It only collects keys: nothing is searched, imported or delivered here.
 */
export function BarcodeBatchScanner({ onDone, onCancel }: { onDone: (keys: string[]) => void; onCancel: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const keysRef = useRef<string[]>([]);
  const lastRef = useRef<LastScan>(null);
  const [keys, setKeys] = useState<string[]>([]);
  const [status, setStatus] = useState<"starting" | "ready" | "error">("starting");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const [listOpen, setListOpen] = useState(false);

  function accept(raw: string) {
    const now = Date.now();
    const result = scanRead(keysRef.current, raw, lastRef.current, now);
    if (result.outcome === "invalid") return;
    lastRef.current = { key: result.key, at: now };
    if (result.outcome === "repeat") return;
    if (result.outcome === "added") {
      keysRef.current = result.keys; setKeys(result.keys); beep();
      setNotice({ kind: "added", text: `${result.keys.length}ª nota lida · NF ${keyNoteNumber(result.key)}` });
    } else setNotice({ kind: "duplicate", text: `NF ${keyNoteNumber(result.key)} já foi lida` });
  }
  const acceptRef = useRef(accept);
  acceptRef.current = accept;

  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(null), 1800); return () => clearTimeout(t); }, [notice]);

  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const canvas = document.createElement("canvas");

    async function open() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (!active) { stream.getTracks().forEach(track => track.stop()); return; }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        const track = stream.getVideoTracks()[0];
        if (track) void continuousCameraFocus(track);
        const native = await nativeCode128Detector(window);
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
        const reader = new BrowserMultiFormatReader(new Map<import("@zxing/library").DecodeHintType, unknown>([
          [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128]],
          [DecodeHintType.TRY_HARDER, true],
        ]));
        if (!active) return;
        setStatus("ready");
        let turn = 0;
        const tick = async () => {
          if (!active) return;
          try {
            if (video.videoWidth && video.videoHeight) {
              if (native) for (const found of await native.detect(video)) acceptRef.current(found.rawValue);
              // The guide band first (sharper, less noise), then the whole frame for a paper held off-centre.
              const guide = guideRef.current;
              let area = { x: 0, y: 0, width: video.videoWidth, height: video.videoHeight };
              if (guide && turn++ % 2 === 0) {
                const rect = guide.getBoundingClientRect();
                try { area = cameraCrop(video.videoWidth, video.videoHeight, video.getBoundingClientRect(), rect); } catch { /* Keep the whole frame. */ }
              }
              const scale = Math.min(1, 1600 / area.width);
              canvas.width = Math.max(1, Math.round(area.width * scale));
              canvas.height = Math.max(1, Math.round(area.height * scale));
              const context = canvas.getContext("2d", { willReadFrequently: true });
              if (context) {
                context.drawImage(video, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);
                try { acceptRef.current(reader.decodeFromCanvas(canvas).getText()); } catch { /* No barcode in this frame. */ }
              }
            }
          } catch { /* A failed frame never stops the reading. */ }
          if (active) timer = setTimeout(() => void tick(), 180);
        };
        void tick();
      } catch (cause) {
        stream?.getTracks().forEach(track => track.stop());
        if (!active) return;
        const denied = cause instanceof DOMException && (cause.name === "NotAllowedError" || cause.name === "SecurityError");
        setError(denied
          ? "O acesso à câmera foi bloqueado. Libere a câmera no navegador e tente de novo, ou use a foto do código de barras na janela anterior."
          : "Não foi possível abrir a câmera aqui. Use a foto do código de barras ou digite a chave na janela anterior.");
        setStatus("error");
      }
    }

    void open();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
      canvas.width = 0; canvas.height = 0;
    };
  }, []);

  function remove(key: string) {
    const next = keysRef.current.filter(k => k !== key);
    keysRef.current = next; setKeys(next);
    if (lastRef.current?.key === key) lastRef.current = null;
    if (!next.length) setListOpen(false);
  }
  function cancel() {
    if (keys.length && !window.confirm(`Descartar ${keys.length} nota(s) lida(s)?`)) return;
    onCancel();
  }

  return <DialogPrimitive.Root open onOpenChange={open => { if (!open) cancel(); }}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Content aria-describedby={undefined} onInteractOutside={e => e.preventDefault()}
        className="fixed inset-0 z-[70] flex flex-col bg-camera-backdrop text-camera-foreground outline-hidden">
        <DialogPrimitive.Title className="sr-only">Leitor de código de barras da DANFE</DialogPrimitive.Title>
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <video ref={videoRef} autoPlay muted playsInline aria-label="Visualização da câmera" className="absolute inset-0 h-full w-full object-cover" />
          <Button type="button" variant="ghost" size="icon" aria-label="Fechar leitor" onClick={cancel}
            className="absolute right-3 top-3 z-20 h-12 w-12 rounded-full bg-camera-backdrop/60 text-camera-foreground hover:bg-camera-backdrop/80 hover:text-camera-foreground"><X className="h-7 w-7" /></Button>

          {status !== "error" && <>
            <div className="pointer-events-none absolute inset-x-0 top-0 z-10 px-14 pt-5 text-center">
              <p className="text-base font-semibold">Aponte o código de barras da DANFE para o molde</p>
              <p className="mt-1 text-xs text-camera-foreground/80">A câmera continua aberta: leia uma nota depois da outra.</p>
            </div>
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-3">
              <div ref={guideRef} data-testid="molde-codigo-barras" data-estado={notice?.kind ?? "aguardando"}
                className={`camera-receipt-guide relative aspect-[4/1] w-full max-w-[48rem] border-2 transition-colors ${notice?.kind === "added" ? "border-success bg-success/25" : notice?.kind === "duplicate" ? "border-warning bg-warning/20" : "border-camera-foreground/70"}`}>
                <span className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 bg-brand-accent/80" />
                <span className="absolute inset-x-0 -bottom-8 text-center text-xs font-semibold tracking-[0.25em] text-camera-foreground/80">CÓDIGO DE BARRAS</span>
              </div>
            </div>
            {notice && <p role="status" className={`absolute inset-x-4 bottom-4 z-10 flex items-center justify-center gap-2 rounded-md px-3 py-3 text-center text-base font-semibold ${notice.kind === "added" ? "bg-success text-success-foreground" : "bg-warning text-warning-foreground"}`}>
              {notice.kind === "added" && <Check className="h-5 w-5 shrink-0" />}{notice.text}
            </p>}
          </>}

          {status === "starting" && <div className="absolute inset-0 flex items-center justify-center gap-2 bg-camera-backdrop/35 text-sm" role="status"><Loader2 className="h-5 w-5 animate-spin" />Abrindo a câmera…</div>}
          {status === "error" && <div className="absolute inset-0 flex items-center justify-center p-8">
            <div className="w-full max-w-sm space-y-4 rounded-lg bg-background p-5 text-center text-foreground" role="alert">
              <p className="text-sm">{error}</p>
              <Button type="button" variant="outline" className="h-12 w-full" onClick={onCancel}>Voltar</Button>
            </div>
          </div>}
        </div>

        {status === "ready" && <div className="shrink-0 space-y-3 bg-camera-backdrop p-4 pb-6">
          <button type="button" disabled={!keys.length} aria-expanded={listOpen} onClick={() => setListOpen(v => !v)}
            className="flex w-full items-center justify-between gap-2 text-left text-sm font-semibold disabled:opacity-70">
            <span>{keys.length === 0 ? "Nenhuma nota lida ainda" : keys.length === 1 ? "1 nota lida" : `${keys.length} notas lidas`}</span>
            {keys.length > 0 && <span className="flex items-center gap-1 text-xs font-normal">{listOpen ? "Ocultar lista" : "Ver lista"}{listOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}</span>}
          </button>
          {listOpen && <ul className="max-h-[32dvh] space-y-1 overflow-auto">
            {keys.map((key, i) => <li key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md bg-camera-foreground/10 px-2 py-1">
              <span className="min-w-0"><span className="block text-sm font-semibold">{i + 1}. NF {keyNoteNumber(key)}</span><span className="block truncate font-mono text-[10px] text-camera-foreground/70">{key}</span></span>
              <Button type="button" variant="ghost" size="icon" aria-label={`Remover NF ${keyNoteNumber(key)}`} onClick={() => remove(key)}
                className="h-10 w-10 shrink-0 text-camera-foreground hover:bg-camera-foreground/20 hover:text-camera-foreground"><Trash2 className="h-4 w-4" /></Button>
            </li>)}
          </ul>}
          <Button type="button" className="h-14 w-full text-base" disabled={!keys.length} onClick={() => onDone(keys)}>
            <Check className="h-6 w-6" />{keys.length ? `Concluir e buscar ${keys.length} nota(s)` : "Concluir"}
          </Button>
        </div>}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>;
}
