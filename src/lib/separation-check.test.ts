import { describe, expect, it } from "vitest";
import { buildCheckPrompt, clueLevel, sanitizeCheck, separationClues, separationProducts, similarProducts, type CheckNote } from "./separation-check";

const item = (codigo: string, descricao: string, quantidade: number, numero = "1") => ({ numero, codigo, descricao, unidade: "CX", quantidade });
const note = (id: string, itens: ReturnType<typeof item>[]): CheckNote => ({ id, numero: id, cliente: `Cliente ${id}`, fornecedor: "F", itens_xml: itens });
const LEITE = "F|100|CX"; const DESN = "F|200|CX";
const load = [
  note("10", [item("100", "LEITE UHT INTEGRAL 1L", 25), item("300", "CREME DE LEITE 200G", 7, "2")]),
  note("11", [item("100", "LEITE UHT INTEGRAL 1L", 60)]),
  note("12", [item("100", "LEITE UHT INTEGRAL 1L", 52), item("200", "LEITE UHT DESNATADO 1L", 10, "2")]),
  note("13", [item("200", "LEITE UHT DESNATADO 1L", 25)]),
  note("14", []),
];

describe("sobra e falta na separação", () => {
  const { produtos, semItens } = separationProducts(load);

  it("lista cada produto com as notas que pedem e avisa as notas sem produtos", () => {
    const leite = produtos.find((p) => p.key === LEITE)!;
    expect(leite.total).toBe(137);
    expect(leite.pedidos.map((a) => [a.numero, a.quantidade])).toEqual([["10", 25], ["11", 60], ["12", 52]]);
    expect(semItens).toEqual(["14"]);
  });

  it("sobrou 25: a nota que pede exatamente 25 vem primeiro", () => {
    const clues = separationClues(produtos, [{ key: LEITE, tipo: "sobra", quantidade: 25 }]);
    expect(clues[0]).toMatchObject({ numero: "10", pede: 25, pontos: 100 });
    expect(clueLevel(clues[0]!.pontos)).toBe("alta");
    expect(clues.map((c) => c.numero).sort()).toEqual(["10", "11", "12"]);
  });

  it("sobrou 27: aponta a nota que pede 52 e pode ter levado 25 (números invertidos)", () => {
    const clues = separationClues(produtos, [{ key: LEITE, tipo: "sobra", quantidade: 27 }]);
    expect(clues[0]).toMatchObject({ numero: "12", pontos: 80 });
    expect(clues[0]!.motivo).toContain("invertidos");
  });

  it("faltou 25: a nota que pede 25 pode ter sido separada duas vezes", () => {
    const clues = separationClues(produtos, [{ key: LEITE, tipo: "falta", quantidade: 25 }]);
    expect(clues[0]).toMatchObject({ numero: "10", pontos: 85 });
  });

  it("sobrou 25 de um e faltou 25 de outro: troca de produto na nota que pede 25", () => {
    const clues = separationClues(produtos, [{ key: DESN, tipo: "sobra", quantidade: 25 }, { key: LEITE, tipo: "falta", quantidade: 25 }]);
    expect(clues[0]).toMatchObject({ numero: "13", key: DESN, pontos: 120 });
    expect(clues[0]!.motivo).toContain("Troca provável");
  });

  it("nota que pede menos que a sobra só aparece como parte dela", () => {
    const clues = separationClues(produtos, [{ key: LEITE, tipo: "sobra", quantidade: 85 }]);
    expect(clues.filter((c) => c.pontos === 65).map((c) => c.numero).sort()).toEqual(["10", "11"]);
    expect(clues.find((c) => c.numero === "12")!.pontos).toBe(15);
  });

  it("reconhece produtos de nome parecido na mesma carga", () => {
    expect(similarProducts(produtos, LEITE).map((p) => p.codigo)).toEqual(["200"]);
  });

  it("a IA só recebe dados da carga e não pode citar nota que não existe", () => {
    const itens = [{ key: LEITE, tipo: "sobra" as const, quantidade: 25 }];
    const prompt = buildCheckPrompt(produtos, itens, separationClues(produtos, itens));
    expect(prompt.input).toContain("SOBROU 25 CX de 100 LEITE UHT INTEGRAL 1L");
    expect(prompt.input).toContain("LEITE UHT DESNATADO 1L");
    const out = sanitizeCheck({ resumo: " Comece pela 10. ", conferir: ["Conte o desnatado"], suspeitas: [
      { nota: "NF 010", codigo: "100", chance: "alta", motivo: "Pede 25." },
      { nota: "999", codigo: "100", chance: "alta", motivo: "inventada" },
      { nota: "10", codigo: "100", chance: "media", motivo: "repetida" },
    ] }, produtos);
    expect(out.suspeitas).toEqual([{ notaId: "10", numero: "10", codigo: "100", chance: "alta", motivo: "Pede 25." }]);
    expect(out.resumo).toBe("Comece pela 10.");
  });
});
