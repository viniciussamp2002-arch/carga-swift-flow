import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
export const driverPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const r = await context.supabase.from("comprovantes").select("id,user_id,storage_path,carga_id").eq("id", data.id).maybeSingle();
    const proof = r.data;
    if (r.error || !proof || proof.user_id !== context.userId || !proof.carga_id) throw new Error("Documento indisponível para este motorista");
    const load = await context.supabase.rpc("portal_cargas");
    if (load.error || !(load.data ?? []).some(item => item.id === proof.carga_id)) throw new Error("Carga finalizada ou não atribuída ao motorista");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const version = await supabaseAdmin.from("canhoto_foto_versoes").select("storage_path").eq("comprovante_id", proof.id).order("versao", { ascending: false }).limit(1).maybeSingle();
    if (version.error) throw new Error("Foto indisponível");
    const f = await supabaseAdmin.storage.from("comprovantes").download(version.data?.storage_path ?? proof.storage_path);
    if (f.error || !f.data) throw new Error("Foto indisponível");
    const bytes = new Uint8Array(await f.data.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { base64: btoa(binary), mime: f.data.type || "image/jpeg" };
  });