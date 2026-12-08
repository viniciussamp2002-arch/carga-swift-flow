import { describe, expect, it } from "vitest";
import { deliveryBlock, numberVariants, receiptFormError, resolveDeliveryNote, resolveOriginNote, resolveReceiptNotes } from "./office-mobile";

const key = (d: string) => d.repeat(44).slice(0, 44);
const notes = [
  { id: "a", numero: "249700", serie: "1", chave_nfe: key("1"), status: "em_rota", recebida: true },
  { id: "b", numero: "249700", serie: "2", chave_nfe: key("2"), status: "em_rota", recebida: true },
  { id: "c", numero: "000555", serie: "1", chave_nfe: key("3"), status: "entregue", recebida: true },
];

describe("portal mobile do escritório", () => {
  it("vincula pela chave de acesso", () => {
    expect(resolveDeliveryNote({ chave: key("2") }, notes)).toEqual({ nota_id: "b" });
  });
  it("nunca vincula automaticamente uma nota ambígua", () => {
    const r = resolveDeliveryNote({ numero: "249700" }, notes);
    expect(r.nota_id).toBeNull();
    expect(r.motivo).toMatch(/mais de uma/);
  });
  it("usa a série para desfazer a ambiguidade", () => {
    expect(resolveDeliveryNote({ numero: "249700", serie: "2" }, notes).nota_id).toBe("b");
  });
  it("não vincula quando nada é legível ou a nota não existe", () => {
    expect(resolveDeliveryNote({}, notes).nota_id).toBeNull();
    expect(resolveDeliveryNote({ numero: "999" }, notes)).toEqual({ nota_id: null, motivo: "Nota não encontrada no sistema" });
  });
  it("impede baixa duplicada e nota fora de condição", () => {
    expect(deliveryBlock(notes[2]!)).toMatch(/já está entregue/);
    expect(deliveryBlock({ ...notes[0]!, recebida: false })).toMatch(/não recebida/);
    expect(deliveryBlock({ ...notes[0]!, carga_id: "x", cargas: { status: "montagem", situacao: "ativa" } })).toMatch(/ainda não saiu/);
    expect(deliveryBlock({ ...notes[0]!, carga_id: "x", cargas: { status: "em_rota", situacao: "ativa" } })).toBeNull();
    expect(deliveryBlock(notes[0]!)).toBeNull();
  });
  it("identifica a nota de origem da devolução só quando é única", () => {
    expect(resolveOriginNote({ numero_origem: "555" }, notes)).toBe("c");
    expect(resolveOriginNote({ numero_origem: "249700" }, notes)).toBeNull();
    expect(resolveOriginNote({ numero: "555" }, notes)).toBeNull();
  });
  it("recibo vincula apenas números que apontam para uma única nota", () => {
    expect(resolveReceiptNotes({ numeros: ["555", "249700", "123"] }, notes)).toEqual(["c"]);
  });
  it("gera variações do número para a busca", () => {
    expect(numberVariants(["000555", null, "abc"])).toEqual(["555", "000000555", "000555"]);
  });
  it("recibo exige valor positivo e data não futura", () => {
    expect(receiptFormError({ valor: null, data: "2026-12-01", hoje: "2026-12-07" })).toMatch(/valor/);
    expect(receiptFormError({ valor: 0, data: "2026-12-01", hoje: "2026-12-07" })).toMatch(/valor/);
    expect(receiptFormError({ valor: 80, data: "2026-12-08", hoje: "2026-12-07" })).toMatch(/futura/);
    expect(receiptFormError({ valor: 80, data: "2026-12-07", hoje: "2026-12-07" })).toBeNull();
  });
});
