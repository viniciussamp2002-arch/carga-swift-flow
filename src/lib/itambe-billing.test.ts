import { describe, expect, it } from "vitest";
import { isItambeSupplier, itambeLines } from "./itambe-billing";

describe("Itambé grouped presentation", () => {
  it("keeps notes of the saved import in one line", () => {
    const rows = [{ id: "1", grupo_importacao: "a" }, { id: "2", grupo_importacao: "a" }];
    expect(itambeLines(rows, (r) => r).map((g) => g.rows.map((r) => r.id))).toEqual([["1", "2"]]);
  });
  it("does not merge different imports or loose notes for the same client", () => {
    const rows = [{ id: "1", grupo_importacao: "a" }, { id: "2", grupo_importacao: "b" }, { id: "3", grupo_importacao: null }, { id: "4", grupo_importacao: null }];
    expect(itambeLines(rows, (r) => r).map((g) => g.rows.map((r) => r.id))).toEqual([["1"], ["2"], ["3"], ["4"]]);
  });
  it("recognizes Itambé without changing other suppliers", () => {
    expect(isItambeSupplier("16.849.231/0011-86")).toBe(true);
    expect(isItambeSupplier("02.089.969/0005-30")).toBe(false);
    expect(isItambeSupplier(null)).toBe(false);
  });
});