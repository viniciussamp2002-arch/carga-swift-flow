import { describe, expect, it } from "vitest";
import { dailyOf, unloadingOf, type NoteService, type UnloadReceipt } from "./note-services";

const receipts: UnloadReceipt[] = [
  { id: "r1", numero: 7, valor: 150, notas: ["a", "b"] },
  { id: "r2", numero: 9, valor: 80.5, notas: ["c"] },
];

describe("descarga e diária por nota no financeiro", () => {
  it("puxa automaticamente o valor do recibo de descarga da nota", () => {
    expect(unloadingOf(["c"], new Map(), receipts)).toEqual({ valor: 80.5, manual: false, recibos: [9] });
  });
  it("conta uma vez só o recibo que cobre várias notas da mesma linha", () => {
    expect(unloadingOf(["a", "b"], new Map(), receipts).valor).toBe(150);
  });
  it("o valor digitado fica salvo e prevalece sobre o recibo", () => {
    const manual = new Map<string, NoteService>([["c", { descarga: 100, diaria: null }]]);
    expect(unloadingOf(["c"], manual, receipts)).toEqual({ valor: 100, manual: true, recibos: [] });
  });
  it("sem recibo e sem valor digitado fica em branco", () => {
    expect(unloadingOf(["z"], new Map(), receipts).valor).toBeNull();
    expect(dailyOf(["z"], new Map())).toBeNull();
  });
  it("a diária é só o que foi digitado", () => {
    const manual = new Map<string, NoteService>([["a", { descarga: null, diaria: 300 }]]);
    expect(dailyOf(["a", "b"], manual)).toBe(300);
    expect(unloadingOf(["a", "b"], manual, receipts).valor).toBe(150);
  });
});
