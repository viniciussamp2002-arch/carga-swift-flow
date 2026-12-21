import { z } from "zod";

export const officePasswordResetSchema = z.object({
  userId: z.string().uuid(),
  password: z.string().min(8, "A senha deve ter pelo menos 8 caracteres").max(128),
  motivo: z.string().trim().min(3, "Informe a justificativa da redefinição").max(300),
});

export function isDriverAccount(user: { tipo_acesso?: string | null; roles?: readonly string[] }) {
  return user.tipo_acesso === "motorista" || (user.roles ?? []).includes("motorista");
}

export function canResetOfficePassword(actor: { isAdmin: boolean; statusAcesso?: string | null }, target: { tipo_acesso?: string | null; roles?: readonly string[] }) {
  return actor.isAdmin && actor.statusAcesso === "ativo" && !isDriverAccount(target);
}