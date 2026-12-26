import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CHECK_SCHEMA, buildCheckPrompt, sanitizeCheck, separationClues, separationProducts, type CheckNote } from "./separation-check";

const input = z.object({
  cargaId: z.string().uuid(),
  itens: z.array(z.object({ key: z.string().min(1).max(300), tipo: z.enum(["sobra", "falta"]), quantidade: z.number().positive().max(1e9) })).min(1).max(20),
});

/**
 * Asks the AI where a leftover or a shortage of an inbound load probably comes from. The notes are read again on the
 * server with the caller's own access, the arithmetic clues are computed in code and the reply is checked against
 * the load, so the AI can only rank and explain notes that really exist. It never writes anything.
 */
export const analisarSobraFalta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(input)
  .handler(async ({ data, context }) => {
    const fail = (erro: string) => ({ erro, json: "" });
    const db = context.supabase;
    const roles = await db.from("user_roles").select("role").eq("user_id", context.userId);
    if (roles.error || !(roles.data ?? []).some((r) => r.role === "administrador" || r.role === "operacional")) throw new Error("Acesso exclusivo do escritório");
    const notas: CheckNote[] = [];
    for (let from = 0; ; from += 1000) {
      const r = await db.from("notas_fiscais").select("id,numero,cliente,cnpj_destinatario,fornecedor,itens_xml").eq("carga_entrada_id", data.cargaId).order("id").range(from, from + 999);
      if (r.error) { console.error("Sobra e falta: leitura das notas falhou", r.error.message); return fail("Não foi possível ler as notas desta carga. Tente de novo."); }
      notas.push(...((r.data ?? []) as unknown as CheckNote[]));
      if ((r.data ?? []).length < 1000) break;
    }
    const { produtos } = separationProducts(notas);
    const itens = data.itens.filter((d) => produtos.some((p) => p.key === d.key));
    if (!itens.length) return fail("Os produtos informados não estão mais nas notas desta carga.");
    const prompt = buildCheckPrompt(produtos, itens, separationClues(produtos, itens));
    let bruto: unknown;
    try {
      const { streamResponse } = await import("@lovable.dev/ai-gateway");
      const stream = await streamResponse({
        model: "openai/gpt-6-astra", instructions: prompt.instructions,
        input: [{ role: "user", content: [{ type: "input_text", text: prompt.input }] }],
        text: { format: { type: "json_schema", name: "sobra_falta", strict: true, schema: CHECK_SCHEMA } },
      });
      let txt = "";
      for await (const ev of stream) if (ev.type === "response.output_text.delta") txt += ev.delta;
      bruto = JSON.parse(txt);
    } catch (e) {
      const { PaymentRequiredError, RateLimitError } = await import("@lovable.dev/ai-gateway");
      console.error("Sobra e falta: IA falhou", e);
      if (e instanceof PaymentRequiredError) return fail("Os créditos de inteligência artificial acabaram. Adicione créditos e tente de novo.");
      if (e instanceof RateLimitError) return fail("Muitos pedidos ao mesmo tempo. Aguarde um minuto e tente de novo.");
      return fail("A IA não conseguiu responder agora. As pistas calculadas continuam valendo; tente de novo.");
    }
    return { erro: null as string | null, json: JSON.stringify(sanitizeCheck(bruto, produtos)) };
  });
