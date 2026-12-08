import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isNfeAccessKey, normalizeAccessKey, officeCanUseDanfe, readDanfePayload } from "./meudanfe";

const input = z.object({ key: z.string().max(100).transform(normalizeAccessKey).refine(isNfeAccessKey, "Chave de NF-e inválida"), format: z.enum(["xml", "da"]), requestSearch: z.boolean().default(false) });
export const obterMeuDanfe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(input)
  .handler(async ({ data, context }) => {
    const [profile, roles] = await Promise.all([
      context.supabase.from("profiles").select("status_acesso").eq("id", context.userId).maybeSingle(),
      context.supabase.from("user_roles").select("role").eq("user_id", context.userId),
    ]);
    if (profile.error || roles.error || !officeCanUseDanfe(profile.data?.status_acesso ?? null, (roles.data ?? []).map(r => r.role))) throw new Error("Acesso exclusivo do escritório");
    // New paid searches are restricted to staff who can operate the system.
    if (data.requestSearch && !(roles.data ?? []).some(r => r.role === "administrador" || r.role === "operacional")) throw new Error("Sem permissão para solicitar uma busca");
    const connectionKey = process.env['UDC_MEUDANFE_API_KEY'];
    const gatewayKey = process.env['LOVABLE_API_KEY'];
    if (!connectionKey || !gatewayKey) throw new Error("Conecte a conta MeuDANFE para continuar");
    const call = async (path: string, method: "GET" | "PUT") => {
      const response = await fetch(`https://connector-gateway.lovable.dev/udc_meudanfe/v2${path}`, {
        method, headers: { Authorization: `Bearer ${gatewayKey}`, "X-Connection-Api-Key": connectionKey, Accept: "application/json" },
        redirect: "manual", signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) {
        const message = response.status === 404 ? "Nota ainda não disponível na sua conta MeuDANFE" : response.status === 402 ? "Saldo insuficiente no MeuDANFE" : response.status === 401 || response.status === 403 ? "Verifique a conexão da conta MeuDANFE" : response.status === 429 ? "MeuDANFE limitou as consultas. Tente mais tarde" : "MeuDANFE não conseguiu concluir a solicitação";
        return { ok: false as const, status: response.status, message };
      }
      return { ok: true as const, payload: await response.json() as unknown };
    };
    if (data.requestSearch) {
      // One explicit request only; no automatic paid retries or unbounded polling.
      const result = await call(`/fd/add/${data.key}`, "PUT");
      if (!result.ok) return result;
      const parsed = z.object({ status: z.string() }).safeParse(result.payload);
      if (!parsed.success) throw new Error("Resposta inválida da busca MeuDANFE");
      if (parsed.data.status !== "OK") return { ok: false as const, status: 202, message: parsed.data.status === "WAITING" || parsed.data.status === "SEARCHING" ? "Busca solicitada. Aguarde alguns segundos e clique novamente em XML ou PDF" : "MeuDANFE não encontrou a nota ou não conseguiu concluir a busca" };
    }
    const result = await call(`/fd/get/${data.format}/${data.key}`, "GET");
    if (!result.ok) return result;
    return { ok: true as const, content: readDanfePayload(result.payload, data.format) };
  });
