import { describe, expect, it } from "vitest";
import { fmtBRL, fmtKg, fmtNum } from "./format";

describe("pesos e reais com duas casas decimais", () => {
  it("mostra pesos inteiros e zero com ,00", () => {
    expect(fmtKg(1234)).toBe("1.234,00 kg");
    expect(fmtKg(0)).toBe("0,00 kg");
  });
  it("arredonda somente a apresentação do peso", () => {
    const peso = 1234.567;
    expect(fmtKg(peso)).toBe("1.234,57 kg");
    expect(peso).toBe(1234.567);
    expect(fmtNum(peso, 2)).toBe("1.234,57");
  });
  it("mostra reais inteiros, zero e fracionados com duas casas", () => {
    expect(fmtBRL(1234)).toBe("R$\u00a01.234,00");
    expect(fmtBRL(0)).toBe("R$\u00a00,00");
    expect(fmtBRL(1234.567)).toBe("R$\u00a01.234,57");
  });
  it("não altera a precisão de quantidades e percentuais", () => {
    expect(fmtNum(7)).toBe("7");
    expect(fmtNum(1.23456, 3)).toBe("1,235");
    expect(fmtNum(1.23456, 4)).toBe("1,2346");
  });
});