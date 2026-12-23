import { z } from "zod";
import { buildManualNote, type ManualNoteForm } from "./manual-note";

export const noteEditFormSchema = z.object({
  numero: z.string().max(20), serie: z.string().max(20), dataEmissao: z.string().max(10), chave: z.string().max(44),
  fornecedor: z.string().max(200), cnpjEmissor: z.string().max(18), cliente: z.string().max(200),
  cnpjDestinatario: z.string().max(18), cidade: z.string().max(120), uf: z.string().max(2), regiao: z.string().max(120),
  peso: z.string().max(30), volumes: z.string().max(20), valor: z.string().max(30), observacoes: z.string().max(4000),
}).strict();

export const editInboundNoteSchema = z.object({
  notaId: z.string().uuid(), cargaId: z.string().uuid(), esperado: z.string().datetime({ offset: true }),
  senha: z.string().min(1).max(128), motivo: z.string().trim().min(3).max(1000), form: noteEditFormSchema,
}).strict();

/** Only editable fields: never overwrite receipt, load, status, grouping or XML items. */
export function buildInboundNoteEdit(form: ManualNoteForm, cargaId: string) {
  const built = buildManualNote(form, cargaId);
  if ("error" in built) throw new Error(built.error);
  const { carga_entrada_id, origem, status, recebida, grupo_importacao, ...patch } = built.data;
  return patch;
}

export function inboundEditForm(note: Record<string, any>): ManualNoteForm {
  return {
    numero: String(note["numero"] ?? ""), serie: note["serie"] ?? "", dataEmissao: note["data_emissao"]?.slice(0, 10) ?? "",
    chave: note["chave_nfe"] ?? "", fornecedor: note["fornecedor"] ?? "", cnpjEmissor: note["cnpj_emissor"] ?? "",
    cliente: note["cliente"] ?? "", cnpjDestinatario: note["cnpj_destinatario"] ?? "", cidade: note["cidade"] ?? "",
    uf: note["uf"] ?? "", regiao: note["regiao"] ?? "", peso: String(note["peso"] ?? 0),
    volumes: String(note["volumes"] ?? 0), valor: String(note["valor"] ?? 0), observacoes: note["observacoes"] ?? "",
  };
}