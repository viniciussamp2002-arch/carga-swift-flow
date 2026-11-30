import { describe, expect, it } from "vitest";
import { fitMapCell, loadMapRows, mapLinesPerPage, mapOccurrences, totalsByUnit } from "./load-map";

describe("mapa de carregamento", () => {
  it("agrupa por cidade somando peso e volumes, fornecedor Diversos quando misto", () => {
    const rows = loadMapRows([
      { numero: "1", cidade: "Piripiri", uf: "PI", fornecedor: "Fugini", peso: 100, volumes: 10 },
      { numero: "2", cidade: "Piripiri", uf: "PI", fornecedor: "Rancheiro", peso: 50, volumes: 5 },
      { numero: "3", cidade: "Campo Maior", uf: "PI", fornecedor: "Fugini", peso: 20, volumes: 2 },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ fornecedor: "Diversos", peso: 150, volumes: 15 });
    expect(rows[1]).toMatchObject({ fornecedor: "Fugini", peso: 20, volumes: 2 });
  });
  it("linhas por página respeitam a escolha e o automático fica entre 10 e 20", () => {
    expect(mapLinesPerPage("15", 3)).toBe(15);
    expect(mapLinesPerPage("auto", 3)).toBe(10);
    expect(mapLinesPerPage("auto", 40)).toBe(20);
  });
  it("totaliza por unidade compatível", () => {
    expect(totalsByUnit([{ quantidade: 10, unidade: "cx" }, { quantidade: 13, unidade: "CX" }, { quantidade: 4, unidade: "UN" }])).toBe("23 CX + 4 UN");
  });
  it("reduz a fonte e quebra a linha em vez de cortar as notas", () => {
    // fake measure: every character is size × 0.2 mm wide
    const split = (t: string, size: number, w: number) => { const per = Math.max(1, Math.floor(w / (size * 0.2))); const out: string[] = []; for (let i = 0; i < t.length; i += per) out.push(t.slice(i, i + per)); return out; };
    expect(fitMapCell("curto", 100, 4.9, 8, split)).toEqual({ size: 8, lines: ["curto"] });
    const one = fitMapCell("x".repeat(70), 100, 4.9, 8, split);
    expect(one.lines).toHaveLength(1); expect(one.size).toBeLessThan(8);
    const long = "x".repeat(200), many = fitMapCell(long, 100, 4.9, 8, split);
    expect(many.lines.length).toBeGreaterThan(1); expect(many.lines.join("")).toBe(long);
  });
  it("leva ao mapa só as ocorrências em aberto das notas da carga, na ordem das notas", () => {
    const notes = [{ id: "a", numero: "10", cidade: "Uniao", uf: "PI" }, { id: "b", numero: "20", cidade: "Brejo", uf: "MA" }];
    const r = mapOccurrences([
      { nota_id: "b", status: "aberta", tipo: "falta", quantidade: 12, unidade: "un", produto_codigo: "001", produto_descricao: "LEITE", descricao: "" },
      { nota_id: "a", status: "resolvida", tipo: "avaria" },
      { nota_id: "a", status: "em_analise", tipo: "avaria", descricao: "caixa amassada" },
      { nota_id: "z", status: "aberta", tipo: "falta" },
    ], notes, { falta: "Falta de mercadoria", avaria: "Avaria" });
    expect(r.linhas).toEqual([
      { qtd: "—", produto: "—", cidade: "Uniao/PI", obs: "NF 10 - Avaria: caixa amassada" },
      { qtd: "12 UN", produto: "001 - LEITE", cidade: "Brejo/MA", obs: "NF 20 - Falta de mercadoria" },
    ]);
    expect([...r.notas].sort()).toEqual(["a", "b"]);
  });
});
