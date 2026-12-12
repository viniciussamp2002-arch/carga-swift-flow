import { describe, expect, it } from "vitest";
import { officeDeliveryReady } from "./office-delivery";

describe("baixa pelo escritório", () => {
  it("permite confirmar somente com data, sem motorista, veículo ou canhoto", () => {
    expect(officeDeliveryReady({ data: "2026-12-05", busy: false, carregandoCarga: false })).toBe(true);
  });
  it("mantém data obrigatória", () => {
    expect(officeDeliveryReady({ data: "", busy: false, carregandoCarga: false })).toBe(false);
  });
  it("aguarda registro ou consulta da carga", () => {
    expect(officeDeliveryReady({ data: "2026-12-05", busy: true, carregandoCarga: false })).toBe(false);
    expect(officeDeliveryReady({ data: "2026-12-05", busy: false, carregandoCarga: true })).toBe(false);
  });
});
import { exactNumberPick } from "./office-mobile";

describe("número digitado na baixa pelo celular", () => {
  const rows = [{ numero: "000544" }, { numero: "1544" }, { numero: "700" }];
  it("escolhe sozinho só a nota com exatamente aquele número", () => {
    expect(exactNumberPick("544", rows)?.numero).toBe("000544");
    expect(exactNumberPick("0700", rows)?.numero).toBe("700");
  });
  it("não escolhe quando há duas notas com o mesmo número ou nenhuma", () => {
    expect(exactNumberPick("544", [...rows, { numero: "544" }])).toBeNull();
    expect(exactNumberPick("54", rows)).toBeNull();
    expect(exactNumberPick("piracanjuba", rows)).toBeNull();
  });
});
