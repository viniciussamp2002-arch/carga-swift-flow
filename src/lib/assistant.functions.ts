import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { TOOLS, companyAlerts, greeting, instructions, isOfficeRole, snapshotText, vehicleBoard } from "./assistant";
import { readSnapshot, runTool } from "./assistant.server";

type Ctx = { supabase: Parameters<typeof readSnapshot>[0]; userId: string };
/** The assistant is for the office; a driver-only account is refused here, not just hidden on the screen. */
async function officeRoles(ctx: Ctx): Promise<string[]> {
  const [roles, profile] = await Promise.all([
    ctx.supabase.from("user_roles").select("role").eq("user_id", ctx.userId),
    ctx.supabase.from("profiles").select("status_acesso").eq("id", ctx.userId).maybeSingle(),
  ]);
  const list = (roles.data ?? []).map((r) => String(r.role));
  if (roles.error || profile.data?.status_acesso !== "ativo" || !isOfficeRole(list)) throw new Error("Acesso exclusivo do escritório");
  return list;
}

/** Alerts and headline numbers for the chat button. No AI involved, so it can refresh often. */
export const resumoAssistente = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const papeis = await officeRoles(context);
    const s = await readSnapshot(context.supabase, context.userId, papeis, false);
    const b = vehicleBoard(s.veiculos, s.cargas);
    return {
      nome: s.nome.split(" ")[0] ?? s.nome, saudacao: greeting(s.hora), hoje: s.hoje, alertas: companyAlerts(s),
      numeros: { carrosLivres: b.livres.length, notasLivres: s.deposito.notas, pesoLivre: Math.round(s.deposito.peso), emRota: s.cargas.filter((c) => c.status === "em_rota").length },
    };
  });

const talk = z.object({ mensagem: z.string().trim().max(2000).default(""), modo: z.enum(["conversa", "abertura"]).default("conversa") });
const MAX_ROUNDS = 5;
type InputItem = { role: "user" | "assistant"; content: string } | { type: "function_call"; call_id: string; name: string; arguments: string } | { type: "function_call_output"; call_id: string; output: string };

/**
 * One turn of the conversation. The assistant reads the company's state with the caller's access, may look things up,
 * and may only save the caller's reminders and shared learnings; it never changes operational records.
 */
export const conversarAssistente = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(talk)
  .handler(async ({ data, context }) => {
    const fail = (erro: string) => ({ erro, resposta: "" });
    const papeis = await officeRoles(context);
    const db = context.supabase;
    if (data.modo === "conversa" && !data.mensagem) return fail("Escreva ou fale a sua pergunta.");
    const [s, hist] = await Promise.all([
      readSnapshot(db, context.userId, papeis, true),
      db.from("assistente_mensagens").select("papel,texto").eq("user_id", context.userId).order("created_at", { ascending: false }).limit(24),
    ]);
    const anteriores: InputItem[] = (hist.data ?? []).reverse().map((m) => ({ role: m.papel === "assistant" ? "assistant" : "user", content: m.texto.slice(0, 4000) }));
    const pedido = data.modo === "abertura" ? `[Abertura do dia] ${s.nome.split(" ")[0]} acabou de abrir o sistema. Cumprimente e faça o raio-x do dia.` : data.mensagem;
    let input: InputItem[] = [...anteriores, { role: "user", content: pedido }];
    let resposta = "";
    try {
      const { streamResponse } = await import("@lovable.dev/ai-gateway");
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const stream = await streamResponse({
          model: "openai/gpt-6-astra", instructions: `${instructions()}\n\n=== SITUAÇÃO DA EMPRESA AGORA ===\n${snapshotText(s)}`,
          input, tools: round < MAX_ROUNDS - 1 ? TOOLS : [],
        });
        let txt = ""; const calls: { call_id: string; name: string; arguments: string }[] = [];
        for await (const ev of stream) {
          if (ev.type === "response.output_text.delta") txt += ev.delta;
          else if (ev.type === "response.output_item.done" && ev.item.type === "function_call") calls.push({ call_id: ev.item.call_id, name: ev.item.name, arguments: ev.item.arguments });
        }
        if (!calls.length) { resposta = txt.trim(); break; }
        const outputs: InputItem[] = [];
        for (const c of calls) {
          let args: Record<string, unknown> = {};
          try { args = JSON.parse(c.arguments || "{}") as Record<string, unknown>; } catch { /* the tool reports the missing field */ }
          const out = await runTool(db, context.userId, c.name, args).catch((e: unknown) => { console.error("Assistente: consulta falhou", c.name, e); return { erro: "A consulta falhou." }; });
          outputs.push({ type: "function_call_output", call_id: c.call_id, output: JSON.stringify(out).slice(0, 20000) });
        }
        input = [...input, ...calls.map((c): InputItem => ({ type: "function_call", ...c })), ...outputs];
      }
    } catch (e) {
      const { PaymentRequiredError, RateLimitError } = await import("@lovable.dev/ai-gateway");
      console.error("Assistente de conversa falhou", e);
      if (e instanceof PaymentRequiredError) return fail("Os créditos de inteligência artificial acabaram. Adicione créditos e tente de novo.");
      if (e instanceof RateLimitError) return fail("Muitos pedidos ao mesmo tempo. Aguarde um minuto e tente de novo.");
      return fail("Não consegui responder agora. Tente de novo em instantes.");
    }
    if (!resposta) return fail("Não consegui montar uma resposta. Tente perguntar de outro jeito.");
    // The opening of the day has no typed question, so only the answer is kept.
    const novos = [...(data.modo === "conversa" ? [{ papel: "user", texto: data.mensagem }] : []), { papel: "assistant", texto: resposta.slice(0, 12000) }];
    for (const m of novos) {
      const saved = await db.from("assistente_mensagens").insert(m);
      if (saved.error) console.error("Assistente: conversa não foi guardada", saved.error.message);
    }
    return { erro: null as string | null, resposta };
  });

const MAX_AUDIO = 12 * 1024 * 1024;
/** Turns a recorded voice message into text; the text is then sent as a normal question. */
export const transcreverAudio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => {
    if (!(d instanceof FormData)) throw new Error("Áudio inválido");
    const audio = d.get("audio");
    if (!(audio instanceof File) || audio.size < 1024 || audio.size > MAX_AUDIO) throw new Error("Gravação vazia ou grande demais. Grave de novo.");
    return { audio };
  })
  .handler(async ({ data, context }) => {
    await officeRoles(context);
    try {
      const { transcribeAudio } = await import("@lovable.dev/ai-gateway");
      const r = await transcribeAudio({ model: "openai/gpt-transcribe", file: data.audio, language: "pt", response_format: "json", prompt: "Conversa de escritório de transportadora: notas fiscais, cargas, canhotos, agendamentos, Teresina, Picos, Parnaíba, Piracanjuba, Paquetá." });
      const texto = (typeof r === "string" ? r : r.text).trim();
      return texto ? { erro: null as string | null, texto } : { erro: "Não entendi o áudio. Fale de novo, mais perto do microfone.", texto: "" };
    } catch (e) {
      console.error("Assistente: transcrição falhou", e);
      return { erro: "Não consegui ouvir o áudio agora. Tente de novo ou escreva a pergunta.", texto: "" };
    }
  });
