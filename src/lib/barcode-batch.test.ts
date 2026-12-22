import { describe, expect, it } from "vitest";
import { keyNoteNumber, mergeKeys, scanRead, SCAN_QUIET_MS } from "./barcode-batch";
import { isNfeAccessKey } from "./meudanfe";

function key(nf: number) {
  const body = `2212260058845800070755001${String(nf).padStart(9, "0")}112345678`;
  let total = 0, weight = 2;
  for (let i = 42; i >= 0; i--) { total += Number(body.charAt(i)) * weight; weight = weight === 9 ? 2 : weight + 1; }
  const rest = total % 11;
  return body + String(rest < 2 ? 0 : 11 - rest);
}
const A = key(1501), B = key(1502);

describe("continuous DANFE reading", () => {
  it("builds valid test keys", () => { expect(isNfeAccessKey(A)).toBe(true); expect(isNfeAccessKey(B)).toBe(true); });
  it("accumulates one note after another", () => {
    const first = scanRead([], A, null, 0);
    expect(first).toEqual({ keys: [A], outcome: "added", key: A });
    const second = scanRead(first.keys, B, { key: A, at: 0 }, 400);
    expect(second.outcome).toBe("added");
    expect(second.keys).toEqual([A, B]);
  });
  it("never adds the same note twice", () => {
    const again = scanRead([A, B], A, { key: B, at: 0 }, 5000);
    expect(again.outcome).toBe("duplicate");
    expect(again.keys).toEqual([A, B]);
  });
  it("stays silent while the same paper is still under the camera", () => {
    expect(scanRead([A], A, { key: A, at: 1000 }, 1000 + SCAN_QUIET_MS - 1).outcome).toBe("repeat");
    expect(scanRead([A], A, { key: A, at: 1000 }, 1000 + SCAN_QUIET_MS).outcome).toBe("duplicate");
  });
  it("ignores partial or non NF-e barcodes", () => {
    expect(scanRead([A], A.slice(0, 30), null, 0)).toEqual({ keys: [A], outcome: "invalid", key: "" });
    expect(scanRead([A], A.slice(0, 43) + String((Number(A[43]) + 1) % 10), null, 0).outcome).toBe("invalid");
  });
  it("reads the NF number from the key and merges without repeating", () => {
    expect(keyNoteNumber(A)).toBe("1501");
    expect(mergeKeys([A], [B, A])).toEqual([A, B]);
  });
});
