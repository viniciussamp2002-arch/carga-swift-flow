import { describe, expect, it } from "vitest";
import { buildManualNote, EMPTY_MANUAL_NOTE, isSameManualNote, manualNumberVariants } from "./manual-note";

const valid = {
  ...EMPTY_MANUAL_NOTE,
  numero: "000123",
  serie: "2",
  dataEmissao: "2026-12-22",
  chave: "1".repeat(44),
  fornecedor: "Fornecedor LTDA",
  cnpjEmissor: "12.345.678/0001-90",
  cliente: "Cliente Exemplo",
  cnpjDestinatario: "98.765.432/0001-10",
  cidade: "Teresina",
  uf: "pi",
  peso: "1.234,56",
  volumes: "12",
  valor: "9.876,54",
};

describe("cadastro manual de nota na carga de entrada", () => {
  it("monta uma nota individual, vinculada à carga e ainda não recebida", () => {
    const result = buildManualNote(valid, "carga-1");
    expect(result).toEqual({ data: expect.objectContaining({
      numero: "123", serie: "2", chave_nfe: "1".repeat(44), cnpj_emissor: "12345678000190",
      cnpj_destinatario: "98765432000110", uf: "PI", peso: 1234.56, volumes: 12, valor: 9876.54,
      carga_entrada_id: "carga-1", origem: "manual", status: "disponivel", recebida: false, grupo_importacao: null,
    }) });
  });

  it("não inventa zero quando peso, volumes ou valor ficam vazios", () => {
    for (const field of ["peso", "volumes", "valor"] as const) {
      expect(buildManualNote({ ...valid, [field]: "" }, "carga-1")).toHaveProperty("error");
    }
  });

  it("valida UF, chave, documentos e volumes inteiros", () => {
    expect(buildManualNote({ ...valid, uf: "P" }, "carga-1")).toHaveProperty("error");
    expect(buildManualNote({ ...valid, chave: "123" }, "carga-1")).toHaveProperty("error");
    expect(buildManualNote({ ...valid, cnpjDestinatario: "123" }, "carga-1")).toHaveProperty("error");
    expect(buildManualNote({ ...valid, volumes: "1,5" }, "carga-1")).toHaveProperty("error");
  });

  it("reconhece duplicidade pelo emitente, número sem zeros à esquerda e série", () => {
    const built = buildManualNote(valid, "carga-1");
    if (!("data" in built)) throw new Error("Nota válida esperada");
    expect(isSameManualNote({ numero: "000123", serie: "2", cnpj_emissor: "12345678000190" }, built.data)).toBe(true);
    expect(isSameManualNote({ numero: "123", serie: "3", cnpj_emissor: "12345678000190" }, built.data)).toBe(false);
    expect(isSameManualNote({ numero: "123", serie: "2", cnpj_emissor: "11111111000111" }, built.data)).toBe(false);
    expect(isSameManualNote({ numero: "000123", serie: "2", fornecedor: "Fornecedor LTDA", cnpj_emissor: null }, built.data)).toBe(true);
    expect(manualNumberVariants(built.data.numero)).toContain("000123");
    expect(new Set(manualNumberVariants(built.data.numero)).size).toBe(12);
  });

  it("usa o nome do fornecedor quando o CNPJ não foi informado", () => {
    const built = buildManualNote({ ...valid, cnpjEmissor: "" }, "carga-1");
    if (!("data" in built)) throw new Error("Nota válida esperada");
    expect(isSameManualNote({ numero: "123", serie: "2", fornecedor: "fornecedor ltda" }, built.data)).toBe(true);
    expect(isSameManualNote({ numero: "123", serie: "2", fornecedor: "Outro fornecedor" }, built.data)).toBe(false);
  });
});
