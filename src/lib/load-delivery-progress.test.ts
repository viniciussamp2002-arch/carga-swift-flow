import { describe, expect, it } from "vitest";
import { canReturnNote, loadDeliveryProgress } from "./load-delivery-progress";

describe("progresso de entregas da carga", () => {
  it("mostra quantas das dez notas tiveram baixa confirmada", () => {
    const notes = Array.from({ length: 10 }, (_, index) => ({ status: index === 0 ? "entregue" : "em_rota" }));
    expect(loadDeliveryProgress(notes)).toEqual({ total: 10, delivered: 1, returned: 0, percent: 10, complete: false });
  });

  it("não conta outros status como entrega", () => {
    expect(loadDeliveryProgress([{ status: "em_rota" }, { status: "nao_entregue" }, { status: "entregue" }])).toEqual({
      total: 3, delivered: 1, returned: 0, percent: 33, complete: false,
    });
  });

  it("conclui somente quando todas as notas estão entregues", () => {
    expect(loadDeliveryProgress([{ status: "entregue" }, { status: "entregue" }])).toEqual({
      total: 2, delivered: 2, returned: 0, percent: 100, complete: true,
    });
  });

  it("uma carga sem notas nunca aparece como concluída", () => {
    expect(loadDeliveryProgress([])).toEqual({ total: 0, delivered: 0, returned: 0, percent: 0, complete: false });
    expect(loadDeliveryProgress(null).complete).toBe(false);
  });

  it("nota com retorno fecha a carga sem contar como entrega", () => {
    const entregues = Array.from({ length: 12 }, () => ({ status: "entregue" }));
    expect(loadDeliveryProgress(entregues, 1)).toEqual({ total: 13, delivered: 12, returned: 1, percent: 100, complete: true });
    expect(loadDeliveryProgress([...entregues.slice(1), { status: "em_rota" }], 1).complete).toBe(false);
  });

  it("retorno só vale para nota em rota de carga ativa que já saiu", () => {
    expect(canReturnNote({ status: "em_rota", situacao: "ativa" }, { status: "em_rota" })).toBe(true);
    expect(canReturnNote({ status: "finalizada", situacao: "ativa" }, { status: "em_rota" })).toBe(true);
    expect(canReturnNote({ status: "em_rota", situacao: "ativa" }, { status: "entregue" })).toBe(false);
    expect(canReturnNote({ status: "carregamento", situacao: "ativa" }, { status: "carregamento" })).toBe(false);
    expect(canReturnNote({ status: "em_rota", situacao: "cancelada" }, { status: "em_rota" })).toBe(false);
  });
});
