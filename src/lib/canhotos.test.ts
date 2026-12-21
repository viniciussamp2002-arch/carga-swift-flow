import { describe, expect, it } from "vitest";
import { canhotoFileName, currentCanhotoPath, validateCanhotoPhoto, filterCanhotos, type CanhotoFile } from "./canhotos";

const row = (numero: string, cliente = "Mercado A", fornecedor = "Piracanjuba"): CanhotoFile => ({ id: numero + cliente, path: `escritorio/u/${numero}.jpg`, notaId: numero, numero, cliente, fornecedor, cidade: "Teresina / PI", data: null, origem: "escritorio" });

describe("explorador de canhotos", () => {
  it("usa a última foto sem alterar a original nem depender da ordem recebida", () => {
    const proof = { storage_path: "original.jpg", canhoto_foto_versoes: [{ versao: 2, storage_path: "nova.jpg" }, { versao: 1, storage_path: "anterior.jpg" }] };
    expect(currentCanhotoPath(proof)).toBe("nova.jpg");
    expect(proof.storage_path).toBe("original.jpg");
    expect(currentCanhotoPath({ storage_path: "original.jpg" })).toBe("original.jpg");
  });
  it("aceita somente fotos não vazias de até 15 MB", () => {
    expect(validateCanhotoPhoto({ type: "image/jpeg", size: 15 * 1024 * 1024 })).toBeNull();
    expect(validateCanhotoPhoto({ type: "application/pdf", size: 100 })).not.toBeNull();
    expect(validateCanhotoPhoto({ type: "image/png", size: 15 * 1024 * 1024 + 1 })).not.toBeNull();
    expect(validateCanhotoPhoto({ type: "image/png", size: 0 })).not.toBeNull();
  });
  it("nomeia o arquivo pelo número da nota", () => {
    expect(canhotoFileName("544", "escritorio/u/abc.jpg")).toBe("canhoto-NF-544.jpg");
    expect(canhotoFileName("000544", "x/y.PNG")).toBe("canhoto-NF-000544.png");
    expect(canhotoFileName("12", "x/sem-extensao")).toBe("canhoto-NF-12.jpg");
  });
  it("pesquisa pelo número da nota e mostra primeiro a nota exata", () => {
    const rows = [row("1544"), row("000544"), row("700")];
    expect(filterCanhotos(rows, "544").map((r) => r.numero)).toEqual(["000544", "1544"]);
    expect(filterCanhotos(rows, "999")).toEqual([]);
  });
  it("pesquisa por cliente ou fornecedor sem depender de acento", () => {
    const rows = [row("1", "Armazém São João"), row("2", "Mercado B", "Italac")];
    expect(filterCanhotos(rows, "sao joao").map((r) => r.numero)).toEqual(["1"]);
    expect(filterCanhotos(rows, "italac").map((r) => r.numero)).toEqual(["2"]);
  });
  it("sem pesquisa mostra todos", () => {
    expect(filterCanhotos([row("1"), row("2")], "  ")).toHaveLength(2);
  });
});
