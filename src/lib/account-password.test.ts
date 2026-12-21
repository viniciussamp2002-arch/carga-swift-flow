import { describe, expect, it } from "vitest";
import { MASTER_PASSWORD_RESET_EMAIL, canResetOfficePassword, canResetPassword, isDriverAccount, officePasswordResetSchema, passwordErrorMessage, WEAK_PASSWORD_MESSAGE } from "./account-password";

describe("account-password", () => {
  it("permite redefinir senhas apenas para o administrador principal vinicius.sousa.transmeridalog@hotmail.com ativo", () => {
    expect(canResetPassword({ isAdmin: true, statusAcesso: "ativo", email: MASTER_PASSWORD_RESET_EMAIL })).toBe(true);
    expect(canResetPassword({ isAdmin: true, statusAcesso: "ativo", email: "VINICIUS.SOUSA.TRANSMERIDALOG@HOTMAIL.COM" })).toBe(true);
    expect(canResetPassword({ isAdmin: true, statusAcesso: "ativo", email: "maurojunior.tic75@gmail.com" })).toBe(false);
    expect(canResetPassword({ isAdmin: true, statusAcesso: "inativo", email: MASTER_PASSWORD_RESET_EMAIL })).toBe(false);
    expect(canResetPassword({ isAdmin: false, statusAcesso: "ativo", email: MASTER_PASSWORD_RESET_EMAIL })).toBe(false);
  });

  it("permite redefinir senha do escritório apenas para o administrador principal em conta não motorista", () => {
    expect(canResetOfficePassword({ isAdmin: true, statusAcesso: "ativo", email: MASTER_PASSWORD_RESET_EMAIL }, { tipo_acesso: "administracao", roles: ["administrador"] })).toBe(true);
    expect(canResetOfficePassword({ isAdmin: true, statusAcesso: "ativo", email: "samuelcamposoficial1@gmail.com" }, { tipo_acesso: "administracao", roles: ["administrador"] })).toBe(false);
    expect(canResetOfficePassword({ isAdmin: true, statusAcesso: "ativo", email: MASTER_PASSWORD_RESET_EMAIL }, { tipo_acesso: "motorista", roles: ["motorista"] })).toBe(false);
    expect(isDriverAccount({ tipo_acesso: "administracao", roles: ["motorista"] })).toBe(true);
  });

  it("exige senha com pelo menos 8 caracteres e justificativa", () => {
    const id = "8c60aa19-0cef-44a7-856b-1fa7055b6b78";
    expect(officePasswordResetSchema.safeParse({ userId: id, password: "1234567", motivo: "Solicitado" }).success).toBe(false);
    expect(officePasswordResetSchema.safeParse({ userId: id, password: "12345678", motivo: "  " }).success).toBe(false);
    expect(officePasswordResetSchema.safeParse({ userId: id, password: "12345678", motivo: "Esqueceu a senha" }).success).toBe(true);
  });

  it("avisa que a senha é fácil demais quando o serviço de acesso a recusa, e mantém o aviso geral nos outros erros", () => {
    expect(passwordErrorMessage({ code: "weak_password", name: "AuthWeakPasswordError" }, "Não foi possível redefinir a senha")).toBe(WEAK_PASSWORD_MESSAGE);
    expect(passwordErrorMessage({ name: "AuthWeakPasswordError" }, "x")).toBe(WEAK_PASSWORD_MESSAGE);
    expect(passwordErrorMessage({ code: "user_not_found" }, "Não foi possível redefinir a senha")).toBe("Não foi possível redefinir a senha");
    expect(passwordErrorMessage(null, "Não foi possível redefinir a senha")).toBe("Não foi possível redefinir a senha");
  });
});
