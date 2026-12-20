import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { loadCities } from "./planning";
import { PLAN_SCHEMA, assemble, buildPrompt, cityBlocks, routeMemory, sanitizePlan, type AssistNote, type HistoryLoad } from "./load-assistant";

const NOTE_COLS = "id,numero,cliente,cnpj_destinatario,fornecedor,cnpj_emissor,cidade,uf,peso,volumes,agendamentos(agendado,data_agendada)";
const input = z.object({
  veiculos: z.array(z.object({ placa: z.string().trim().min(1).max(12), capacidade: z.number().positive().max(80000) })).min(1).max(12),
  hoje: z.string().max(1000).default(""),
});

/**
 * Suggests how to split today's free depot notes between the vehicles the office named. It reads the loads that
 * already left (the "memory"), asks the AI only for the city grouping and order, and computes the notes and
 * weights itself. It never writes: the office turns a suggestion into plans through the normal planning action.
 */
export const sugerirMontagem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(input)
  .handler(async ({ data, context }) => {
    const fail = (erro: string) => ({ erro, json: "" });
    const db = context.supabase;
    const roles = await db.from("user_roles").select("role").eq("user_id", context.userId);
    if (roles.error || !(roles.data ?? []).some((r) => r.role === "administrador" || r.role === "operacional")) throw new Error("Acesso exclusivo do escritório");
    const veiculos = data.veiculos.filter((v, i, a) => a.findIndex((o) => o.placa.toUpperCase() === v.placa.toUpperCase()) === i);

    // Free depot notes: received, available, in no load, no plan and no romaneio (a romaneio always moves whole, from the Rancheiro tab).
    const notas: AssistNote[] = []; let aguardandoAgendamento = 0;
    for (let from = 0; ; from += 1000) {
      const r = await db.from("notas_fiscais").select(NOTE_COLS).eq("status", "disponivel").eq("recebida", true)
        .is("carga_id", null).is("planejamento_id", null).is("romaneio_id", null).order("id").range(from, from + 999);
      if (r.error) { console.error("Assistente: leitura de notas falhou", r.error.message); return fail("Não foi possível ler as notas disponíveis. Tente de novo."); }
      for (const row of (r.data ?? []) as unknown as Record<string, unknown>[]) {
        const ag = [row["agendamentos"]].flat().filter(Boolean) as { agendado?: boolean | null; data_agendada?: string | null }[];
        const agendada = ag.find((a) => a.agendado && a.data_agendada)?.data_agendada ?? null;
        // A client that requires scheduling only rides once the delivery date is confirmed.
        if (ag.length && !agendada) { aguardandoAgendamento += 1; continue; }
        notas.push({
          id: String(row["id"]), numero: String(row["numero"] ?? ""), cliente: (row["cliente"] as string | null) ?? null, cnpj_destinatario: (row["cnpj_destinatario"] as string | null) ?? null,
          fornecedor: (row["fornecedor"] as string | null) ?? null, cnpj_emissor: (row["cnpj_emissor"] as string | null) ?? null, cidade: (row["cidade"] as string | null) ?? null,
          uf: (row["uf"] as string | null) ?? null, peso: Number(row["peso"] ?? 0) || 0, volumes: Number(row["volumes"] ?? 0) || 0, agendada,
        });
      }
      if ((r.data ?? []).length < 1000) break;
    }
    const [rom, hist, ori] = await Promise.all([
      db.from("notas_fiscais").select("id", { count: "exact", head: true }).eq("status", "disponivel").eq("recebida", true).is("carga_id", null).is("planejamento_id", null).not("romaneio_id", "is", null),
      db.from("cargas").select("numero,mapa_layout,placa,veiculos:veiculo_id(placa),notas_fiscais(id,cidade,uf,peso)").eq("situacao", "ativa").in("status", ["em_rota", "finalizada"]).order("numero", { ascending: false }).limit(400),
      db.from("assistente_montagem_orientacoes").select("texto").maybeSingle(),
    ]);
    if (hist.error) { console.error("Assistente: leitura do histórico falhou", hist.error.message); return fail("Não foi possível ler o histórico das cargas. Tente de novo."); }
    const avisos = { aguardandoAgendamento, romaneios: rom.count ?? 0 };
    const historico: HistoryLoad[] = ((hist.data ?? []) as unknown as Record<string, unknown>[]).flatMap((c): HistoryLoad[] => {
      const ns = ((c["notas_fiscais"] as { id: string; cidade: string | null; uf: string | null; peso: number | null }[] | null) ?? []).map((x) => ({ ...x, numero: "" }));
      if (!ns.length) return [];
      const placa = (c["veiculos"] as { placa?: string | null } | null)?.placa ?? (c["placa"] as string | null) ?? null;
      return [{ numero: Number(c["numero"]), placa, cidades: loadCities(ns, c["mapa_layout"]), peso: ns.reduce((s, x) => s + Number(x.peso ?? 0), 0) }];
    });
    if (!notas.length) return { erro: "Não há notas livres no depósito para montar carga agora.", json: JSON.stringify({ notas: [], avisos, historico: historico.length }) };

    const blocks = cityBlocks(notas);
    const cities = blocks.map((b) => b.cidade);
    const prompt = buildPrompt({ vehicles: veiculos, blocks, memory: routeMemory(historico, cities), orientacoes: ori.data?.texto ?? "", hoje: data.hoje });
    let bruto: unknown;
    try {
      const { streamResponse } = await import("@lovable.dev/ai-gateway");
      const stream = await streamResponse({
        model: "openai/gpt-6-astra", instructions: prompt.instructions,
        input: [{ role: "user", content: [{ type: "input_text", text: prompt.input }] }],
        text: { format: { type: "json_schema", name: "montagem_cargas", strict: true, schema: PLAN_SCHEMA } },
      });
      let txt = "";
      for await (const ev of stream) if (ev.type === "response.output_text.delta") txt += ev.delta;
      bruto = JSON.parse(txt);
    } catch (e) {
      const { PaymentRequiredError, RateLimitError } = await import("@lovable.dev/ai-gateway");
      console.error("Assistente de montagem falhou", e);
      if (e instanceof PaymentRequiredError) return fail("Os créditos de inteligência artificial acabaram. Adicione créditos e tente de novo.");
      if (e instanceof RateLimitError) return fail("Muitos pedidos ao mesmo tempo. Aguarde um minuto e tente de novo.");
      return fail("A assistente não conseguiu responder agora. Nada foi alterado; tente de novo.");
    }
    const plano = sanitizePlan(bruto, veiculos, cities);
    // Nested rows travel as one JSON string so the reply stays a plain serializable value.
    return { erro: null as string | null, json: JSON.stringify({ notas, veiculos, plano, distribuicao: assemble(plano, notas, veiculos), avisos, historico: historico.length }) };
  });
