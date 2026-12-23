import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export async function authorizeInboundNoteEdit(client: SupabaseClient<Database>, userId: string, password: string) {
  const [profile, roles] = await Promise.all([
    client.from("profiles").select("status_acesso").eq("id", userId).maybeSingle(),
    client.from("user_roles").select("role").eq("user_id", userId),
  ]);
  if (profile.error || roles.error || profile.data?.status_acesso !== "ativo" ||
    !roles.data?.some(r => r.role === "administrador" || r.role === "operacional")) {
    throw new Error("Apenas o escritório autorizado pode editar notas");
  }
  const expected = process.env["INBOUND_NOTE_EDIT_PASSWORD"];
  if (!expected) throw new Error("A senha de edição ainda não foi configurada");
  const digest = (value: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  const [a, b] = await Promise.all([digest(expected), digest(password)]);
  const left = new Uint8Array(a), right = new Uint8Array(b);
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= (left[i] ?? 0) ^ (right[i] ?? 0);
  if (difference !== 0) throw new Error("Senha de edição incorreta");
}