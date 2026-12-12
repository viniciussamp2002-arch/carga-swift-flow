import { describe, expect, it } from "vitest";
import { classifyKey, recipientGroupKey, validFiscalKey, inboundDeleteError, inboundDeleteNeedsReason } from "./nfe-rules";
const key = "1".repeat(44);
describe("exclusão de notas de entrada selecionadas", () => {
  it("exige seleção", () => expect(inboundDeleteError([])).not.toBeNull());
  it("permite notas recebidas ou não, ainda disponíveis", () => {
    expect(inboundDeleteError([{ status: "disponivel", carga_id: null }])).toBeNull();
    expect(inboundDeleteError([{ status: "disponivel" }, { status: "disponivel" }])).toBeNull();
  });
  it("bloqueia a seleção inteira se uma nota está em carga de saída ou entregue", () => {
    expect(inboundDeleteError([{ status: "disponivel" }, { status: "disponivel", carga_id: "c1" }])).not.toBeNull();
    expect(inboundDeleteError([{ status: "entregue" }])).not.toBeNull();
  });
  it("exige motivo quando alguma nota já foi recebida", () => {
    expect(inboundDeleteNeedsReason([{ recebida: false }])).toBe(false);
    expect(inboundDeleteNeedsReason([{ recebida: false }, { recebida: true }])).toBe(true);
  });
  it("exige motivo quando a nota tem ocorrência, mesmo sem ter sido recebida", () => {
    const has = (id: string) => id === "b";
    expect(inboundDeleteNeedsReason([{ id: "a", recebida: false }], has)).toBe(false);
    expect(inboundDeleteNeedsReason([{ id: "a", recebida: false }, { id: "b", recebida: false }], has)).toBe(true);
  });
});
describe("fiscal import rules", () => {
  it("requires 44 digits", () => { expect(validFiscalKey(key)).toBe(true); expect(validFiscalKey("1".repeat(43))).toBe(false); expect(validFiscalKey("a".repeat(44))).toBe(false); });
  it("rejects a duplicate but accepts another file", () => { const seen = new Set<string>(); expect(classifyKey(key, seen, [])).toBeNull(); expect(classifyKey(key, seen, [])).toBe("XML repetido neste lote"); expect(classifyKey("2".repeat(44), seen, [])).toBeNull(); });
  it("protects legacy grouped keys", () => { expect(classifyKey(key, new Set(), [{ chave_nfe: null, chaves_agrupadas: [key] }])).toBe("NF já cadastrada"); });
  it("groups only the same recipient in the same inbound load", () => {
    const n = { id: "1", cnpj_destinatario: "12.345.678/0001-90", carga_entrada_id: "A" };
    expect(recipientGroupKey(n)).toBe(recipientGroupKey({ ...n, id: "2", cnpj_destinatario: "12345678000190" }));
    expect(recipientGroupKey(n)).not.toBe(recipientGroupKey({ ...n, carga_entrada_id: "B" }));
    expect(recipientGroupKey(n)).not.toBe(recipientGroupKey({ ...n, cnpj_destinatario: "99999999000190" }));
  });
  it("never groups notes with missing recipient IDs", () => { expect(recipientGroupKey({ id: "1", cnpj_destinatario: null })).not.toBe(recipientGroupKey({ id: "2", cnpj_destinatario: null })); });
});
import { importGroupKey } from "./nfe-rules";
describe("importGroupKey", () => {
  it("joins only notes from the same grouped import", () => {
    expect(importGroupKey({ id: "1", grupo_importacao: "g" })).toBe(importGroupKey({ id: "2", grupo_importacao: "g" }));
    expect(importGroupKey({ id: "1", grupo_importacao: "g" })).not.toBe(importGroupKey({ id: "2", grupo_importacao: "h" }));
  });
  it("keeps individually imported notes of the same client apart", () => {
    expect(importGroupKey({ id: "1", grupo_importacao: null })).not.toBe(importGroupKey({ id: "2", grupo_importacao: null }));
  });
});
import { manualGroupError } from "./nfe-rules";
describe("manualGroupError", () => {
  it("allows two or more notes of the same client", () => {
    expect(manualGroupError([{ cnpj_destinatario: "12.345.678/0001-90" }, { cnpj_destinatario: "12345678000190" }])).toBeNull();
  });
  it("refuses a single note, different clients and notes without CNPJ/CPF", () => {
    expect(manualGroupError([{ cnpj_destinatario: "12345678000190" }])).toMatch(/duas notas/);
    expect(manualGroupError([{ cnpj_destinatario: "12345678000190" }, { cnpj_destinatario: "99999999000190" }])).toMatch(/mesmo cliente/);
    expect(manualGroupError([{ cnpj_destinatario: "12345678000190" }, { cnpj_destinatario: null }])).toMatch(/sem CNPJ/);
  });
});
