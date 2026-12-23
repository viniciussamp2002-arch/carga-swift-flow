import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { buildInboundNoteEdit, editInboundNoteSchema } from "./inbound-note-edit";

export const unlockInboundNoteEdit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ senha: z.string().min(1).max(128) }).strict())
  .handler(async ({ data, context }) => {
    const { authorizeInboundNoteEdit } = await import("./inbound-note-edit.server");
    await authorizeInboundNoteEdit(context.supabase, context.userId, data.senha);
    return { ok: true };
  });

export const saveInboundNoteEdit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(editInboundNoteSchema)
  .handler(async ({ data, context }) => {
    const { authorizeInboundNoteEdit } = await import("./inbound-note-edit.server");
    await authorizeInboundNoteEdit(context.supabase, context.userId, data.senha);
    const patch = buildInboundNoteEdit(data.form, data.cargaId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc("editar_nota_entrada_servidor", {
      _autor: context.userId, _nota: data.notaId, _carga: data.cargaId, _esperado: data.esperado,
      _dados: patch, _motivo: data.motivo,
    });
    if (result.error) throw new Error(result.error.code === "23505" ? "Esta NF ou chave de acesso já está cadastrada" : result.error.message);
    return { ok: true, versao: result.data };
  });