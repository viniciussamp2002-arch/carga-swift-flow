import { describe, expect, it } from "vitest";
import { billingLayout, billingLines, joinDistinct, lineReady, spreadsheetText } from "./supplier-billing";

type R = { id: string; g: string | null; st: string | null };
const get = { id: (r: R) => r.id, grupo: (r: R) => r.g, stage: (r: R) => r.st };

describe("supplier billing", () => {
  it("both Piracanjuba CNPJs use the Piracanjuba screen; other suppliers keep the standard one", () => {
    expect(billingLayout("02.089.969/0005-30")).toBe("piracanjuba");
    expect(billingLayout("02089969001340")).toBe("piracanjuba");
    expect(billingLayout("16849231001186")).toBe("padrao");
    expect(billingLayout(null)).toBe("padrao");
  });
  it("grouped notes share one line and loose notes stay alone", () => {
    const lines = billingLines<R>([{ id: "1", g: "a", st: "pendente" }, { id: "2", g: "a", st: "pendente" }, { id: "3", g: null, st: "pendente" }, { id: "4", g: null, st: "pendente" }], get);
    expect(lines.map((l) => l.notas.map((n) => n.id))).toEqual([["1", "2"], ["3"], ["4"]]);
  });
  it("a group with one note not delivered yet cannot be sent", () => {
    const [line] = billingLines<R>([{ id: "1", g: "a", st: "pendente" }, { id: "2", g: "a", st: "pendente" }, { id: "3", g: "a", st: null }], get);
    expect(lineReady(line!)).toBe(false);
    expect(line!.faltam.map((n) => n.id)).toEqual(["3"]);
    const [done] = billingLines<R>([{ id: "1", g: "a", st: "pendente" }, { id: "2", g: "a", st: "pendente" }, { id: "3", g: "a", st: "pendente" }], get);
    expect(lineReady(done!)).toBe(true);
  });
  it("lines with nothing left to send are not listed", () => {
    expect(billingLines<R>([{ id: "1", g: "a", st: "enviada" }, { id: "2", g: "a", st: null }, { id: "3", g: null, st: "paga" }], get)).toEqual([]);
  });
  it("copied text has one row per line and one cell per value", () => {
    expect(spreadsheetText([["123", "10 / 11", "T1", "D9"], ["124", "12", "", "a\tb"]])).toBe("123\t10 / 11\tT1\tD9\n124\t12\t\ta b");
    expect(joinDistinct(["1", "", null, "1", "2"])).toBe("1 / 2");
  });
});
