import { afterEach, expect, it, vi } from "vitest";
import { buildInboundNoteEdit, editInboundNoteSchema, inboundEditForm } from "./inbound-note-edit";
import { authorizeInboundNoteEdit } from "./inbound-note-edit.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const original = { id: "note", numero: "123", fornecedor: "Fornecedor", cliente: "Cliente", cidade: "Teresina", uf: "PI", peso: 100, volumes: 10, valor: 1000, recebida: true, status: "em_rota", itens_xml: [{ codigo: "A" }] };
afterEach(() => vi.unstubAllEnvs());

it("edita todos os campos do formulário sem sobrescrever operação ou produtos XML", () => {
  const form = inboundEditForm(original);
  const patch = buildInboundNoteEdit({ ...form, numero: "124", peso: "150,50", volumes: "12", valor: "1.200,00", observacoes: "Corrigida" }, "load");
  expect(patch).toMatchObject({ numero: "124", peso: 150.5, volumes: 12, valor: 1200, observacoes: "Corrigida" });
  for (const key of ["id", "recebida", "status", "itens_xml", "carga_id", "carga_entrada_id", "origem", "grupo_importacao", "planejamento_id"]) expect(patch).not.toHaveProperty(key);
  expect(original.recebida).toBe(true);
  expect(original.itens_xml).toEqual([{ codigo: "A" }]);
});

it("recusa peso negativo e volumes fracionários", () => {
  expect(() => buildInboundNoteEdit({ ...inboundEditForm(original), peso: "-1" }, "load")).toThrow("peso válido");
  expect(() => buildInboundNoteEdit({ ...inboundEditForm(original), volumes: "1,5" }, "load")).toThrow("número inteiro");
});

it("a confirmação exige senha, motivo e versão e não aceita campos operacionais adicionais", () => {
  const input = { notaId: "00000000-0000-4000-8000-000000000001", cargaId: "00000000-0000-4000-8000-000000000002", esperado: "2026-12-23T17:00:00Z", senha: "test-only", motivo: "Correção", form: inboundEditForm(original) };
  expect(editInboundNoteSchema.safeParse(input).success).toBe(true);
  expect(editInboundNoteSchema.safeParse({ ...input, senha: "" }).success).toBe(false);
  expect(editInboundNoteSchema.safeParse({ ...input, motivo: " " }).success).toBe(false);
  expect(editInboundNoteSchema.safeParse({ ...input, esperado: "" }).success).toBe(false);
  expect(editInboundNoteSchema.safeParse({ ...input, form: { ...input.form, recebida: false } }).success).toBe(false);
});

function client(role: string, status = "ativo") {
  return { from: (table: string) => ({ select: () => ({ eq: () => table === "profiles" ? { maybeSingle: async () => ({ data: { status_acesso: status }, error: null }) } : Promise.resolve({ data: [{ role }], error: null }) }) }) } as unknown as SupabaseClient<Database>;
}

it("confere a senha no servidor e falha quando não está configurada", async () => {
  vi.stubEnv("INBOUND_NOTE_EDIT_PASSWORD", "test-only-password");
  await expect(authorizeInboundNoteEdit(client("operacional"), "actor", "test-only-password")).resolves.toBeUndefined();
  await expect(authorizeInboundNoteEdit(client("operacional"), "actor", "wrong")).rejects.toThrow("Senha de edição incorreta");
  vi.stubEnv("INBOUND_NOTE_EDIT_PASSWORD", "");
  await expect(authorizeInboundNoteEdit(client("administrador"), "actor", "test-only-password")).rejects.toThrow("não foi configurada");
});

it("a senha correta não libera motorista, financeiro ou conta inativa", async () => {
  vi.stubEnv("INBOUND_NOTE_EDIT_PASSWORD", "test-only-password");
  for (const role of ["motorista", "consulta", "financeiro", "conferente"]) await expect(authorizeInboundNoteEdit(client(role), "actor", "test-only-password")).rejects.toThrow("escritório autorizado");
  await expect(authorizeInboundNoteEdit(client("administrador", "pendente"), "actor", "test-only-password")).rejects.toThrow("escritório autorizado");
});