import { describe, expect, it } from "vitest";
import { loadMapRows, mapLinesPerPage, totalsByUnit } from "./load-map";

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
});
