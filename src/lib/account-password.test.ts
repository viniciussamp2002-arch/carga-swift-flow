import { describe, expect, it } from "vitest";
import { canResetOfficePassword, isDriverAccount, officePasswordResetSchema } from "./account-password";

describe("account-password", () => {
  it("permite redefinir senha do escritório apenas para administrador ativo em conta não motorista", () => {
    expect(canResetOfficePassword({ isAdmin: true, statusAcesso: "ativo" }, { tipo_acesso: "administracao", roles: ["administrador"] })).toBe(true);
    expect(canResetOfficePassword({ isAdmin: true, statusAcesso: "inativo" }, { tipo_acesso: "administracao", roles: ["consulta"] })).toBe(false);
    expect(canResetOfficePassword({ isAdmin: false, statusAcesso: "ativo" }, { tipo_acesso: "administracao", roles: ["operacional"] })).toBe(false);
    expect(canResetOfficePassword({ isAdmin: true, statusAcesso: "ativo" }, { tipo_acesso: "motorista", roles: ["motorista"] })).toBe(false);
    expect(isDriverAccount({ tipo_acesso: "administracao", roles: ["motorista"] })).toBe(true);
  });

  it("exige senha com pelo menos 8 caracteres e justificativa", () => {
    const id = "8c60aa19-0cef-44a7-856b-1fa7055b6b78";
    expect(officePasswordResetSchema.safeParse({ userId: id, password: "1234567", motivo: "Solicitado" }).success).toBe(false);
    expect(officePasswordResetSchema.safeParse({ userId: id, password: "12345678", motivo: "  " }).success).toBe(false);
    expect(officePasswordResetSchema.safeParse({ userId: id, password: "12345678", motivo: "Esqueceu a senha" }).success).toBe(true);
  });
});