import { useEffect, useRef, useState } from "react";
import { Camera, FileImage, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";

const MAX_SIDE = 2560;

/** Live rear-camera view with a visual receipt guide; the guide never crops the captured photo. */
export function DocumentCamera({ onCapture, onCancel, onNative }: { onCapture: (file: File) => void; onCancel: () => void; onNative: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<"starting" | "ready" | "error">("starting");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    async function open() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        if (!active) { stream.getTracks().forEach((track) => track.stop()); return; }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        if (active) setStatus("ready");
      } catch (cause) {
        stream?.getTracks().forEach((track) => track.stop());
        if (!active) return;
        const denied = cause instanceof DOMException && (cause.name === "NotAllowedError" || cause.name === "SecurityError");
        setError(denied
          ? "O acesso à câmera foi bloqueado. Libere a câmera no navegador ou use a câmera do aparelho."
          : "Não foi possível abrir a câmera aqui. Você ainda pode usar a câmera do aparelho.");
        setStatus("error");
      }
    }

    void open();
    return () => {
      active = false;
      stream?.getTracks().forEach((track) => track.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
      document.body.style.overflow = oldOverflow;
    };
  }, []);

  async function capture() {
    const video = videoRef.current;
    if (!video?.videoWidth || !video.videoHeight || busy) return;
    setBusy(true);
    try {
      const scale = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("canvas");
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
      if (!blob) throw new Error("blob");
      onCapture(new File([blob], `canhoto-${Date.now()}.jpg`, { type: "image/jpeg" }));
    } catch {
      setError("Não foi possível registrar a foto. Tente novamente ou use a câmera do aparelho.");
      setStatus("error");
    } finally {
      setBusy(false);
    }
  }

  return <div className="fixed inset-0 z-[70] flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label="Câmera do canhoto">
    <div className="relative min-h-0 flex-1 overflow-hidden">
      <video ref={videoRef} autoPlay muted playsInline aria-label="Visualização da câmera" className="absolute inset-0 h-full w-full object-cover" />
      <Button type="button" variant="ghost" size="icon" aria-label="Cancelar câmera" onClick={onCancel}
        className="absolute right-3 top-3 z-20 h-12 w-12 rounded-full bg-black/60 text-white hover:bg-black/80 hover:text-white"><X className="h-7 w-7" /></Button>

      {status !== "error" && <>
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 bg-linear-to-b from-black/80 to-transparent px-14 pb-10 pt-5 text-center">
          <p className="text-base font-semibold">Posicione o canhoto dentro do molde</p>
          <p className="mt-1 text-xs text-white/80">Depois da foto, você ainda poderá ajustar o recorte.</p>
        </div>
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-8 pb-14 pt-24">
          <div data-testid="molde-canhoto" className="relative aspect-[4/3] w-full max-w-md border border-white/70">
            <span className="absolute -left-0.5 -top-0.5 h-9 w-9 border-l-4 border-t-4 border-brand-accent" />
            <span className="absolute -right-0.5 -top-0.5 h-9 w-9 border-r-4 border-t-4 border-brand-accent" />
            <span className="absolute -bottom-0.5 -left-0.5 h-9 w-9 border-b-4 border-l-4 border-brand-accent" />
            <span className="absolute -bottom-0.5 -right-0.5 h-9 w-9 border-b-4 border-r-4 border-brand-accent" />
            <span className="absolute inset-x-0 bottom-3 text-center text-xs font-semibold tracking-[0.25em] text-white/70">CANHOTO</span>
          </div>
        </div>
      </>}

      {status === "starting" && <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/35 text-sm" role="status"><Loader2 className="h-5 w-5 animate-spin" />Abrindo a câmera…</div>}
      {status === "error" && <div className="absolute inset-0 flex items-center justify-center p-8">
        <div className="w-full max-w-sm space-y-4 rounded-lg bg-background p-5 text-center text-foreground" role="alert">
          <p className="text-sm">{error}</p>
          <Button type="button" className="h-12 w-full" onClick={onNative}><FileImage className="h-5 w-5" />Usar câmera do aparelho</Button>
          <Button type="button" variant="outline" className="h-12 w-full" onClick={onCancel}>Cancelar</Button>
        </div>
      </div>}
    </div>

    {status === "ready" && <div className="shrink-0 bg-black p-5 pb-8">
      <Button type="button" className="h-16 w-full text-lg" disabled={busy} onClick={() => void capture()}>
        {busy ? <Loader2 className="h-7 w-7 animate-spin" /> : <Camera className="h-7 w-7" />}Tirar foto do canhoto
      </Button>
    </div>}
  </div>;
}
