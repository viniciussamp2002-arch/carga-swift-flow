import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import ReactMarkdown from "react-markdown";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { conversarAssistente, resumoAssistente, transcreverAudio } from "@/lib/assistant.functions";
import { ASSISTANT_NAME, isOfficeRole, teresinaNow, type CompanyAlert } from "@/lib/assistant";
import { toast } from "sonner";
import { AlertTriangle, ChevronDown, ChevronRight, Loader2, MessageCircle, Mic, Send, Square, Trash2, X } from "lucide-react";

type Msg = { id: string; papel: string; texto: string; created_at: string };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const MIME = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];
const EXT: Record<string, string> = { "audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg" };

/**
 * Round chat button in the corner of every office screen. The assistant reads the company with the signed-in person's
 * own access and only talks: alerts are computed by the system, and nothing operational is changed from here.
 */
export function AssistantChat() {
  const { user, roles } = useAuth();
  const qc = useQueryClient();
  const allowed = !!user && isOfficeRole(roles);
  const uid = user?.id ?? "";
  const resumo = useServerFn(resumoAssistente);
  const conversar = useServerFn(conversarAssistente);
  const transcrever = useServerFn(transcreverAudio);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [showAlerts, setShowAlerts] = useState(true);
  const [hello, setHello] = useState(false);
  const [recording, setRecording] = useState(false);
  const [hearing, setHearing] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const opened = useRef("");
  const end = useRef<HTMLDivElement | null>(null);
  const box = useRef<HTMLTextAreaElement | null>(null);

  const { data: info } = useQuery({ queryKey: ["assistente", "resumo", uid], queryFn: () => resumo(), enabled: allowed, staleTime: 60_000, refetchInterval: 5 * 60_000, retry: 1 });
  const { data: msgs = [], isSuccess: loaded } = useQuery({
    queryKey: ["assistente", "mensagens", uid], enabled: allowed && open,
    queryFn: async (): Promise<Msg[]> => {
      const r = await supabase.from("assistente_mensagens").select("id,papel,texto,created_at").eq("user_id", uid).order("created_at", { ascending: false }).limit(60);
      if (r.error) throw r.error;
      return (r.data ?? []).reverse();
    },
  });

  const talk = useMutation({
    mutationFn: async (v: { mensagem: string; modo: "conversa" | "abertura" }) => {
      const r = await conversar({ data: v });
      if (r.erro) throw new Error(r.erro);
      return r;
    },
    onMutate: (v) => setPending(v.modo === "conversa" ? v.mensagem : ""),
    onError: (e: Error, v) => { toast.error(e.message); if (v.modo === "conversa") setText((t) => t || v.mensagem); },
    // Only the conversation is awaited: the alert badge refreshes on its own, so the next question is never held back by it.
    onSettled: async () => { void qc.invalidateQueries({ queryKey: ["assistente", "resumo"] }); await qc.invalidateQueries({ queryKey: ["assistente", "mensagens"] }); setPending(null); },
  });
  const clear = useMutation({
    mutationFn: async () => { const r = await supabase.from("assistente_mensagens").delete().eq("user_id", uid); if (r.error) throw new Error(r.error.message); },
    onSuccess: () => { opened.current = info?.hoje ?? opened.current; return qc.invalidateQueries({ queryKey: ["assistente", "mensagens"] }); },
    onError: () => toast.error("Não foi possível limpar a conversa."),
  });

  const alertas: CompanyAlert[] = info?.alertas ?? [];
  const urgentes = alertas.filter((a) => a.nivel === "urgente").length;
  const helloKey = `tm-assistente-ola:${uid}`;
  // First visit of the day on this device: a short hello next to the button, never an automatic AI call.
  useEffect(() => { if (info && !open && localStorage.getItem(helloKey) !== info.hoje) setHello(true); }, [info, open, helloKey]);
  const dismissHello = () => { if (info) localStorage.setItem(helloKey, info.hoje); setHello(false); };

  // The day's briefing is written once, the first time the chat is opened on a day with no answer yet.
  const busy = talk.isPending;
  const startTalk = talk.mutate;
  useEffect(() => {
    const today = info?.hoje;
    // The day is Teresina's, and it is remembered per day so a tab left open overnight gets the next day's briefing.
    if (!open || !loaded || busy || !today || opened.current === today) return;
    opened.current = today;
    if (!msgs.some((m) => m.papel === "assistant" && teresinaNow(new Date(m.created_at)).hoje === today)) startTalk({ mensagem: "", modo: "abertura" });
  }, [open, loaded, busy, msgs, startTalk, info?.hoje]);
  useEffect(() => { if (open) end.current?.scrollIntoView({ block: "end" }); }, [open, msgs.length, pending, busy]);
  useEffect(() => { if (open) box.current?.focus(); }, [open]);
  useEffect(() => () => { recorder.current?.stream.getTracks().forEach((t) => t.stop()); }, []);

  if (!allowed) return null;

  const send = (value: string) => {
    const mensagem = value.trim();
    if (!mensagem || busy) return;
    setText("");
    talk.mutate({ mensagem, modo: "conversa" });
  };
  const openChat = () => { dismissHello(); setOpen(true); };

  async function record() {
    if (recording) { recorder.current?.stop(); return; }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { toast.error("Este navegador não grava áudio. Escreva a pergunta."); return; }
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { toast.error("Libere o microfone no navegador para mandar áudio."); return; }
    const mime = MIME.find((m) => MediaRecorder.isTypeSupported(m));
    const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      setRecording(false);
      const type = (rec.mimeType || mime || "audio/webm").split(";")[0] ?? "audio/webm";
      const blob = new Blob(chunks, { type });
      // A tap that records almost nothing is not worth sending.
      if (blob.size < 1024) { toast.error("Gravação muito curta. Toque no microfone, fale e toque de novo para enviar."); return; }
      setHearing(true);
      try {
        const form = new FormData();
        form.append("audio", new File([blob], `pergunta.${EXT[type] ?? "webm"}`, { type }));
        const r = await transcrever({ data: form });
        if (r.erro) toast.error(r.erro); else send(r.texto);
      } catch { toast.error("Não consegui ouvir o áudio agora. Tente de novo ou escreva a pergunta."); }
      finally { setHearing(false); }
    };
    recorder.current = rec;
    rec.start();
    setRecording(true);
  }

  return (
    <>
      {hello && !open && info && (
        <div className="fixed bottom-20 right-4 z-40 w-[min(20rem,calc(100vw-2rem))] rounded-lg border bg-popover p-3 text-sm text-popover-foreground shadow-lg" role="status" data-testid="assistente-ola">
          <button type="button" onClick={dismissHello} className="absolute right-1.5 top-1.5 rounded p-1 text-muted-foreground hover:bg-muted" aria-label="Fechar aviso"><X className="h-3.5 w-3.5" /></button>
          <p className="pr-5 font-semibold">{info.saudacao}, {info.nome}!</p>
          <p className="mt-1 text-muted-foreground">
            {alertas.length ? `Tenho ${plural(alertas.length, "aviso", "avisos")} para você${urgentes ? `, ${plural(urgentes, "urgente", "urgentes")}` : ""}.` : "Nenhum aviso por enquanto."}{" "}
            {plural(info.numeros.carrosLivres, "carro livre", "carros livres")} no pátio e {plural(info.numeros.notasLivres, "nota", "notas")} para sair.
          </p>
          <Button size="sm" className="mt-2" onClick={openChat}>Ver o resumo do dia</Button>
        </div>
      )}

      {open && (
        <section role="dialog" aria-label={ASSISTANT_NAME} onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
          className="fixed inset-x-2 bottom-20 top-14 z-40 flex flex-col overflow-hidden rounded-lg border bg-background shadow-2xl sm:inset-x-auto sm:right-4 sm:top-auto sm:h-[min(40rem,calc(100vh-7rem))] sm:w-[26rem]">
          <header className="flex items-center gap-2 bg-header px-3 py-2 text-header-foreground">
            <MessageCircle className="h-4 w-4 shrink-0" />
            <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{ASSISTANT_NAME}</h2>
            <Button size="icon" variant="ghost" className="h-7 w-7 hover:bg-header-foreground/10 hover:text-header-foreground" disabled={!msgs.length || clear.isPending || busy} onClick={() => { if (window.confirm("Apagar toda a sua conversa com a assistente? Lembretes e aprendizados continuam guardados.")) clear.mutate(); }} aria-label="Limpar conversa" title="Limpar conversa"><Trash2 className="h-4 w-4" /></Button>
            <Button size="icon" variant="ghost" className="h-7 w-7 hover:bg-header-foreground/10 hover:text-header-foreground" onClick={() => setOpen(false)} aria-label="Fechar assistente"><X className="h-4 w-4" /></Button>
          </header>

          {alertas.length > 0 && (
            <div className="border-b bg-muted/40 text-xs">
              <button type="button" className="flex w-full items-center gap-1.5 px-3 py-1.5 font-semibold" onClick={() => setShowAlerts((v) => !v)} aria-expanded={showAlerts}>
                {showAlerts ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                <AlertTriangle className={`h-3.5 w-3.5 ${urgentes ? "text-destructive-ink" : "text-expiry-moderate"}`} />
                Avisos de agora ({alertas.length})
              </button>
              {showAlerts && (
                <ul className="max-h-36 space-y-1 overflow-y-auto px-3 pb-2" data-testid="assistente-avisos">
                  {alertas.map((a, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${a.nivel === "urgente" ? "bg-destructive" : "bg-expiry-moderate"}`} aria-hidden="true" />
                      <span className="min-w-0 flex-1">{a.nivel === "urgente" && <span className="sr-only">Urgente: </span>}{a.texto}</span>
                      {a.to && <Link to={a.to} onClick={() => setOpen(false)} className="shrink-0 font-semibold text-primary underline-offset-2 hover:underline">Abrir</Link>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex-1 space-y-2 overflow-y-auto p-3" aria-live="polite">
            {!msgs.length && !busy && <p className="pt-6 text-center text-sm text-muted-foreground">Pergunte o que quiser sobre a empresa: depósito, cargas na rua, carros livres, agendamentos, documentos. Pode escrever ou mandar áudio.</p>}
            {msgs.map((m) => <Bubble key={m.id} mine={m.papel === "user"} text={m.texto} />)}
            {pending ? <Bubble mine text={pending} /> : null}
            {busy && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />Olhando como está a empresa…</p>}
            <div ref={end} />
          </div>

          <form className="flex items-end gap-1.5 border-t p-2" onSubmit={(e) => { e.preventDefault(); send(text); }}>
            <Textarea ref={box} value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={2000} placeholder={recording ? "Gravando… toque no quadrado para enviar" : hearing ? "Ouvindo o áudio…" : "Escreva sua pergunta"} aria-label="Mensagem para a assistente"
              className="max-h-28 min-h-9 flex-1 resize-none py-2 text-sm" disabled={recording || hearing}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }} />
            <Button type="button" size="icon" variant={recording ? "destructive" : "outline"} className="h-9 w-9 shrink-0" onClick={record} disabled={busy || hearing} aria-label={recording ? "Parar e enviar o áudio" : "Mandar áudio"} title={recording ? "Parar e enviar o áudio" : "Mandar áudio"}>
              {hearing ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : recording ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </Button>
            <Button type="submit" size="icon" className="h-9 w-9 shrink-0" disabled={busy || recording || hearing || !text.trim()} aria-label="Enviar mensagem"><Send className="h-4 w-4" /></Button>
          </form>
        </section>
      )}

      <button type="button" onClick={() => (open ? setOpen(false) : openChat())} aria-label={open ? "Fechar assistente" : `Abrir ${ASSISTANT_NAME}${alertas.length ? `, ${plural(alertas.length, "aviso", "avisos")}` : ""}`} aria-expanded={open}
        className="fixed bottom-4 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg ring-2 ring-brand-accent transition-transform hover:scale-105 focus-visible:outline-hidden focus-visible:ring-4 motion-reduce:transition-none">
        {open ? <X className="h-6 w-6" /> : <MessageCircle className="h-6 w-6" />}
        {!open && alertas.length > 0 && (
          <span className={`absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold ${urgentes ? "bg-destructive text-destructive-foreground" : "bg-expiry-moderate text-expiry-moderate-contrast"}`} data-testid="assistente-contador">{alertas.length}</span>
        )}
      </button>
    </>
  );
}

function Bubble({ mine, text }: { mine: boolean; text: string }) {
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`} data-testid={mine ? "msg-usuario" : "msg-assistente"}>
      <div className={`max-w-[88%] rounded-lg px-3 py-2 text-sm break-words ${mine ? "bg-primary text-primary-foreground whitespace-pre-wrap" : "bg-muted text-foreground [&_li]:ml-4 [&_ol]:list-decimal [&_p+p]:mt-2 [&_p+ul]:mt-1 [&_ul+p]:mt-2 [&_ul]:list-disc [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_table]:text-xs [&_td]:pr-2"}`}>
        {mine ? text : <ReactMarkdown>{text}</ReactMarkdown>}
      </div>
    </div>
  );
}
