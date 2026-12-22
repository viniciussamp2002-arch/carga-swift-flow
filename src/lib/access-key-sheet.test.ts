import { describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { accessKeyTemplate, readAccessKeySheet, lookupAccessKeys, missingKeys, waitingKeys, replaceResults } from "./access-key-sheet";
function key(number: number) {
  const base = `352612123456780001955500100${String(number).padStart(7, "0")}100000001`;
  let sum = 0, weight = 2;
  for (let i = 42; i >= 0; i--) { sum += Number(base[i]) * weight; weight = weight === 9 ? 2 : weight + 1; }
  const mod = sum % 11;
  return base + (mod < 2 ? 0 : 11 - mod);
}
function book(rows: unknown[][]) {
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Chaves"); return wb;
}
describe("planilha de chaves", () => {
  it("modelo tem coluna de texto e instruções sem chaves fictícias", () => {
    const wb = XLSX.read(XLSX.write(accessKeyTemplate(), { type: "array", bookType: "xlsx" }), { type: "array", cellNF: true });
    expect(wb.Sheets["Chaves"]?.["A2"]?.z).toBe("@");
    expect(wb.SheetNames).toContain("Instruções");
    expect(readAccessKeySheet(wb).keys).toEqual([]);
  });
  it("preserva 44 dígitos, ignora vazios e consulta repetidas uma vez", () => {
    const k = key(1); const result = readAccessKeySheet(book([["Chave de acesso"], [k], [""], [` ${k} `], [key(2)]]));
    expect(result).toEqual({ keys: [k, key(2)], errors: [], duplicates: 1 });
  });
  it("recusa números arredondados e chaves inválidas com a linha", () => {
    const result = readAccessKeySheet(book([["Chave de acesso"], [Number(key(1))], ["123"]]));
    expect(result.keys).toEqual([]); expect(result.errors[0]).toContain("Linha 2"); expect(result.errors[1]).toContain("Linha 3");
  });
  it("exige o cabeçalho do modelo", () => {
    expect(() => readAccessKeySheet(book([["Nota"], [key(1)]]))).toThrow("Chave de acesso");
  });
  it("continua após falhas e mantém somente XML validado", async () => {
    const lookup = vi.fn().mockResolvedValueOnce({ ok: true, content: "xml1" }).mockResolvedValueOnce({ ok: false, message: "Não disponível" }).mockResolvedValueOnce({ ok: true, content: "outra chave" }).mockRejectedValueOnce(new Error("Conexão"));
    const validate = (xml: string) => { if (xml === "outra chave") throw new Error("Chave diferente"); };
    const result = await lookupAccessKeys(["1", "1", "2", "3", "4"], lookup, validate, vi.fn());
    expect(lookup).toHaveBeenCalledTimes(4);
    expect(result).toEqual([{ key: "1", content: "xml1" }, { key: "2", error: "Não disponível" }, { key: "3", error: "Chave diferente" }, { key: "4", error: "Conexão" }]);
  });
  it("separa as notas que faltam das que aguardam a busca e troca só as respostas novas", async () => {
    const lookup = vi.fn().mockResolvedValueOnce({ ok: true, content: "xml1" }).mockResolvedValueOnce({ ok: false, status: 404, message: "Não disponível" }).mockResolvedValueOnce({ ok: false, status: 429, message: "Limite" });
    const first = await lookupAccessKeys(["1", "2", "3"], lookup, vi.fn(), vi.fn());
    expect(missingKeys(first)).toEqual(["2"]);
    expect(waitingKeys(first)).toEqual([]);
    const after = replaceResults(first, [{ key: "2", error: "Busca solicitada", status: 202 }]);
    expect(after.map(r => r.key)).toEqual(["1", "2", "3"]);
    expect(missingKeys(after)).toEqual([]);
    expect(waitingKeys(after)).toEqual(["2"]);
    expect(replaceResults(after, [{ key: "2", content: "xml2" }])[1]).toEqual({ key: "2", content: "xml2" });
  });
});
