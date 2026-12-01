import { describe, expect, it } from "vitest";
import { fitOneLine, groupedNumberWidth, textEm } from "./print-fit";

const nfs = (n: number) => Array.from({ length: n }, (_, i) => String(2563000 + i)).join(", ");

describe("grouped NF print sizing", () => {
  it("keeps the base font when the numbers already fit", () => {
    expect(fitOneLine("2563594", 100)).toEqual({ size: 10, wrap: false });
  });
  it("shrinks the font so many notes stay on one line", () => {
    const text = nfs(8);
    const fit = fitOneLine(text, 250);
    expect(fit.wrap).toBe(false);
    expect(fit.size).toBeLessThan(10);
    expect(textEm(text) * fit.size).toBeLessThanOrEqual(250);
  });
  it("stops at the minimum size and wraps only when it cannot fit", () => {
    expect(fitOneLine(nfs(60), 250)).toEqual({ size: 5.5, wrap: true });
  });
  it("widens the NF column for the longest group, within the cap", () => {
    expect(groupedNumberWidth(["2563594"], 80, 300)).toBe(80);
    expect(groupedNumberWidth([nfs(40)], 80, 300)).toBe(300);
    const w = groupedNumberWidth([nfs(5)], 80, 300);
    expect(w).toBeGreaterThan(80);
    expect(w).toBeLessThan(300);
  });
});
