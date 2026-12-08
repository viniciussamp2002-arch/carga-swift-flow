import { describe, expect, it } from "vitest";
import { loadDeliveryProgress } from "./load-delivery-progress";

describe("progresso de entregas da carga", () => {
  it("mostra quantas das dez notas tiveram baixa confirmada", () => {
    const notes = Array.from({ length: 10 }, (_, index) => ({ status: index === 0 ? "entregue" : "em_rota" }));
    expect(loadDeliveryProgress(notes)).toEqual({ total: 10, delivered: 1, percent: 10, complete: false });
  });

  it("não conta outros status como entrega", () => {
    expect(loadDeliveryProgress([{ status: "em_rota" }, { status: "nao_entregue" }, { status: "entregue" }])).toEqual({
      total: 3, delivered: 1, percent: 33, complete: false,
    });
  });

  it("conclui somente quando todas as notas estão entregues", () => {
    expect(loadDeliveryProgress([{ status: "entregue" }, { status: "entregue" }])).toEqual({
      total: 2, delivered: 2, percent: 100, complete: true,
    });
  });

  it("uma carga sem notas nunca aparece como concluída", () => {
    expect(loadDeliveryProgress([])).toEqual({ total: 0, delivered: 0, percent: 0, complete: false });
    expect(loadDeliveryProgress(null).complete).toBe(false);
  });
});
