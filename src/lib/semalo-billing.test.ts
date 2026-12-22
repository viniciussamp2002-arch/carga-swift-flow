import { describe, expect, it } from "vitest";
import { isSemaloSupplier, semaloSections, semaloSheet, type SemaloNote } from "./semalo-billing";

const note = (nf: string, cidade: string, frete: number): SemaloNote => ({ nf, cliente: "Cliente", cidade, uf: "PI", entrega: "20/12/2026", peso: 10, valorNf: 100, frete });

describe("Semalo billing", () => {
  it("covers both branches and no other supplier", () => {
    expect(isSemaloSupplier("36.804.268/0013-67")).toBe(true);
    expect(isSemaloSupplier("36804268001448")).toBe(true);
    expect(isSemaloSupplier("14515522000130")).toBe(false);
  });
  it("keeps Teresina apart from the other cities", () => {
    const s = semaloSections([note("1", "Teresina", 5), note("2", "Parnaíba", 7), note("3", "TERESINA", 3)], (n) => n);
    expect(s.map((x) => [x.key, x.rows.map((r) => r.nf)])).toEqual([["teresina", ["1", "3"]], ["outras", ["2"]]]);
    expect(semaloSections([note("2", "Parnaíba", 7)], (n) => n).map((x) => x.key)).toEqual(["outras"]);
  });
  it("exports each section with its subtotal and a grand total", () => {
    const sheet = semaloSheet([note("1", "Teresina", 5.1), note("2", "Parnaíba", 7.2), note("3", "Teresina", 3)]);
    expect(sheet.find((r) => r[0] === "TOTAL TERESINA")).toEqual(["TOTAL TERESINA", "2 nota(s)", "", "", 20, 200, 8.1]);
    expect(sheet.find((r) => r[0] === "TOTAL DEMAIS CIDADES")).toEqual(["TOTAL DEMAIS CIDADES", "1 nota(s)", "", "", 10, 100, 7.2]);
    expect(sheet.at(-1)).toEqual(["TOTAL GERAL", "3 nota(s)", "", "", 30, 300, 15.3]);
  });
});
