import { describe, expect, it } from "vitest";
import { lineReady } from "./supplier-billing";
import { rancheiroAmount, rancheiroLines, rancheiroReturnPending, rancheiroTotals, type RancheiroNote } from "./rancheiro-billing";

const n = (id: string, romaneioId: string | null, stage: string | null, status = "entregue"): RancheiroNote => ({ id, romaneioId, status, stage });

describe("rancheiro billing", () => {
  it("shows one line per romaneio, not one per note", () => {
    const lines = rancheiroLines([n("a", "r1", "pendente"), n("b", "r1", "pendente"), n("c", "r2", "pendente")], (x) => x);
    expect(lines.map((l) => l.pendentes.length)).toEqual([2, 1]);
  });

  it("holds a romaneio while a note is still not delivered", () => {
    const [line] = rancheiroLines([n("a", "r1", "pendente"), n("b", "r1", null, "em_rota")], (x) => x);
    expect(lineReady(line!)).toBe(false);
  });

  it("does not hold a romaneio because of a fully returned note", () => {
    const [line] = rancheiroLines([n("a", "r1", "pendente"), n("b", "r1", null, "devolvida")], (x) => x);
    expect(lineReady(line!)).toBe(true);
    expect(line!.pendentes).toHaveLength(1);
  });

  it("hides a romaneio already sent and keeps a loose note as its own line", () => {
    const lines = rancheiroLines([n("a", "r1", "enviada"), n("b", null, "pendente")], (x) => x);
    expect(lines.map((l) => l.key)).toEqual(["nota:b"]);
  });

  it("reads the return discount from the calculation", () => {
    const a = rancheiroAmount(1000, 450, { peso_devolvido: 100, peso_liquido: 900, total_original: 500 });
    expect(a).toMatchObject({ devolvido: 100, liquido: 900, original: 500, desconto: 50 });
    expect(rancheiroAmount(1000, 500, {})).toMatchObject({ devolvido: 0, liquido: 1000, desconto: 0 });
  });

  it("adds the romaneio and leaves the freight pending when a note is not calculated", () => {
    const done = rancheiroTotals([rancheiroAmount(1000, 450, { peso_devolvido: 100, total_original: 500 }), rancheiroAmount(200, 100.1, null)]);
    expect(done).toEqual({ peso: 1200, devolvido: 100, liquido: 1100, frete: 550.1, desconto: 50 });
    expect(rancheiroTotals([rancheiroAmount(10, null, null)]).frete).toBeNull();
  });

  it("treats a return without checked weight as pending", () => {
    expect(rancheiroReturnPending({ nota_origem_id: "a", peso_devolvido: null, documental: "conferido" })).toBe(true);
    expect(rancheiroReturnPending({ nota_origem_id: "a", peso_devolvido: 10, documental: "pendente" })).toBe(true);
    expect(rancheiroReturnPending({ nota_origem_id: "a", peso_devolvido: 10, documental: "conferido" })).toBe(false);
  });
});
