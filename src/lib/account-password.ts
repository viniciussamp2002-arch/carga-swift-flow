import { z } from "zod";

export const MASTER_PASSWORD_RESET_EMAIL = "vinicius.sousa.transmeridalog@hotmail.com";

export const officePasswordResetSchema = z.object({
  userId: z.string().uuid(),
  password: z.string().min(8, "A senha deve ter pelo menos 8 caracteres").max(128),
  motivo: z.string().trim().min(3, "Informe a justificativa da redefinição").max(300),
});

export function isPasswordResetOwner(email?: string | null) {
  return Boolean(email && email.trim().toLowerCase() === MASTER_PASSWORD_RESET_EMAIL);
}

export function isDriverAccount(user: { tipo_acesso?: string | null; roles?: readonly string[] }) {
  return user.tipo_acesso === "motorista" || (user.roles ?? []).includes("motorista");
}

export function canResetPassword(actor: { isAdmin: boolean; statusAcesso?: string | null; email?: string | null }) {
  return actor.isAdmin && actor.statusAcesso === "ativo" && isPasswordResetOwner(actor.email);
}

export function canResetOfficePassword(actor: { isAdmin: boolean; statusAcesso?: string | null; email?: string | null }, target: { tipo_acesso?: string | null; roles?: readonly string[] }) {
  return canResetPassword(actor) && !isDriverAccount(target);
}
export const WEAK_PASSWORD_MESSAGE = "Senha recusada por ser muito fácil de adivinhar (como 12345678). Escolha outra, misturando letras e números.";

// The sign-in service refuses passwords found in public leak lists; that is the only refusal the user can fix by typing another one.
export function isWeakPasswordError(error: unknown) {
  if (typeof error !== "object" || error === null) return false;
  const e = error as { code?: unknown; name?: unknown };
  return e.code === "weak_password" || e.name === "AuthWeakPasswordError";
}

export function passwordErrorMessage(error: unknown, fallback: string) {
  return isWeakPasswordError(error) ? WEAK_PASSWORD_MESSAGE : fallback;
}
