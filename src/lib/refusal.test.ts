import { describe, expect, it } from "vitest";
import { matchByNumber, noteStatusLabel, refaturaError, refusalHiddenFromDepot, refusalStage, type RefaturaRow } from "./refusal";

const row = (p: Partial<RefaturaRow>): RefaturaRow => ({ numero: "", cliente: "", cnpj_destinatario: "", cidade: "", uf: "", peso: "", valor: "", volumes: "", chave_nfe: "", ...p });

describe("recusa e refatura", () => {
  it("mostra a nota recusada conforme a etapa da refatura", () => {
    expect(noteStatusLabel({ status: "devolvida", refatura: null })).toBe("Recusada");
    expect(noteStatusLabel({ status: "devolvida", refatura: "aguardando" })).toBe("Aguardando refatura");
    expect(noteStatusLabel({ status: "devolvida", refatura: "refaturada" })).toBe("Refaturada");
    expect(noteStatusLabel({ status: "em_rota", refatura: null })).toBe("Em rota");
    expect(refusalStage({ status: "disponivel", refatura: "aguardando" })).toBeNull();
  });
  it("mantém no depósito só a nota que aguarda refatura", () => {
    expect(refusalHiddenFromDepot({ status: "devolvida", refatura: "aguardando" })).toBe(false);
    expect(refusalHiddenFromDepot({ status: "devolvida", refatura: null })).toBe(true);
    expect(refusalHiddenFromDepot({ status: "devolvida", refatura: "refaturada" })).toBe(true);
    expect(refusalHiddenFromDepot({ status: "disponivel" })).toBe(false);
  });
  it("exige número novo e cliente em cada nota da refatura", () => {
    expect(refaturaError("1234", [])).toMatch(/ao menos uma/);
    expect(refaturaError("1234", [row({ cliente: "A" })])).toMatch(/número da nova nota/);
    expect(refaturaError("1234", [row({ numero: "001234", cliente: "A" })])).toMatch(/diferente/);
    expect(refaturaError("1234", [row({ numero: "5000" })])).toMatch(/cliente/);
    expect(refaturaError("1234", [row({ numero: "5000", cliente: "A" }), row({ numero: "5000", cliente: "B" })])).toMatch(/repetido/);
    expect(refaturaError("1234", [row({ numero: "5000", cliente: "A", chave_nfe: "123" })])).toMatch(/44/);
  });
  it("aceita uma nota dividida em várias, inclusive já cadastrada", () => {
    expect(refaturaError("1234", [row({ numero: "5000", cliente: "A" }), row({ numero: "5001", cliente: "B" }), row({ id: "x", numero: "5002" })])).toBeNull();
  });
  it("encontra a nota digitada ignorando zeros à esquerda", () => {
    const notes = [{ numero: "000123", numeros_agrupados: [] }, { numero: "1230" }, { numero: "77", numeros_agrupados: ["123"] }];
    expect(matchByNumber("123", notes).map((n) => n.numero)).toEqual(["000123", "77"]);
    expect(matchByNumber("", notes)).toEqual([]);
  });
});
