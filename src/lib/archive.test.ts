import { describe, expect, it } from "vitest";
import { VEHICLE_DOC_TYPES, docKey, docShortLabel, parseDecimal, tireMoves } from "./archive";

describe("movimentações de pneu por situação", () => {
  it("pneu em estoque pode ser instalado, recapado ou descartado", () => expect(tireMoves("estoque")).toEqual(["instalacao", "recapagem", "descarte"]));
  it("pneu em uso precisa ser removido antes de outra instalação", () => expect(tireMoves("em_uso")).not.toContain("instalacao"));
  it("pneu na recapagem só retorna ou é descartado", () => expect(tireMoves("recapagem")).toEqual(["retorno_recapagem", "descarte"]));
  it("pneu descartado não se movimenta", () => expect(tireMoves("descartado")).toEqual([]));
});

describe("documentos e valores", () => {
  it("renovações do mesmo documento compartilham a chave", () => expect(docKey("v1", "outro", " Laudo ")).toBe(docKey("v1", "outro", "laudo")));
  it("resume o nome do documento nos avisos", () => {
    expect(docShortLabel(VEHICLE_DOC_TYPES, "crlv", "")).toBe("CRLV");
    expect(docShortLabel(VEHICLE_DOC_TYPES, "outro", "Laudo do baú")).toBe("Laudo do baú");
  });
  it("lê valores digitados em reais", () => {
    expect(parseDecimal("1.234,56")).toBe(1234.56);
    expect(parseDecimal("R$ 850")).toBe(850);
    expect(parseDecimal("152.300")).toBe(152300);
    expect(parseDecimal("14.5")).toBe(14.5);
    expect(parseDecimal("")).toBeNull();
    expect(parseDecimal("abc")).toBeNull();
  });
});
