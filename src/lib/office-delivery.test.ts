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