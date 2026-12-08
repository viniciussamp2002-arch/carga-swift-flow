import { describe, expect, it } from "vitest";
import { isNfeAccessKey, normalizeAccessKey, officeCanUseDanfe, readDanfePayload } from "./meudanfe";
const key = "35230562055710000176550010001756821503980339";
describe("NF-e scanning", () => {
  it("reads the complete 44-digit access key", () => { expect(key).toHaveLength(44); expect(isNfeAccessKey(key)).toBe(true); expect(normalizeAccessKey(` ${key.slice(0, 20)} ${key.slice(20)} `)).toBe(key); });
  it("rejects truncated, corrupted and non-NF-e barcodes", () => { expect(isNfeAccessKey(key.slice(1))).toBe(false); expect(isNfeAccessKey(key.slice(0, 43) + "0")).toBe(false); expect(isNfeAccessKey(key.slice(0, 20) + "57" + key.slice(22))).toBe(false); expect(isNfeAccessKey("ABC" + key)).toBe(false); });
});
describe("MeuDANFE", () => {
  it("allows active office staff only", () => { expect(officeCanUseDanfe("ativo", ["operacional"])).toBe(true); expect(officeCanUseDanfe("ativo", ["motorista"])).toBe(false); expect(officeCanUseDanfe("pendente", ["administrador"])).toBe(false); });
  it("extracts XML text and PDF base64 without accepting invalid content", () => { expect(readDanfePayload({ data: "<NFe/>" }, "xml")).toBe("<NFe/>"); expect(readDanfePayload({ data: "JVBERi0xLjQ=" }, "da")).toBe("JVBERi0xLjQ="); expect(() => readDanfePayload({ data: "<html/>" }, "da")).toThrow(); expect(() => readDanfePayload({ error: "no" }, "xml")).toThrow(); });
});
