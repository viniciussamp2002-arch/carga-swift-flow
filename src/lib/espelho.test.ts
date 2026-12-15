import { describe, expect, it } from "vitest";
import { espelhoProblem, parseEspelho, planEspelho, textLines } from "./espelho";

const TEXT = `ESPELHO DE FRETE TRANSPORTE 6100280891
ORDEM DE FRETE: 6100280891 DATA DE EMISSÃO: 14.12.2026
Cliente: A R DA COSTA SUP. CNPJ / I.E.: 47.774.860/0001-46 / 197224563
IT NF REMESSA FOLHA SERVIÇO DFF DESTINO PESO FRETE
17 2580527-3 86430186 1005135933 8101307006   SAO RAIMUNDO NONATO - PI             20,410                 9,80 
CT-E: TOTAIS DO CT-E               20,410                 9,80 
Cliente: RMC COM. DE ALIM. LTDA CNPJ / I.E.: 32.267.292/0057-74 / 128946377
32 2580542-3 86430199 1005135941 8101306997   TIMON - MA          4.563,465             1.277,77 
33 2580543-3 86430200 1005135939 8101307002   TERESINA - PI            625,800               175,23 
Total de Itens:         14 
Valor dos CT-e: R$             1.462,80 
Página 3 de  3  `;

describe("espelho de frete da Piracanjuba", () => {
  it("lê NF, DFF, destino, peso e frete de cada linha", () => {
    const f = parseEspelho(TEXT);
    expect(f.ordem).toBe("6100280891");
    expect(f.entries).toEqual([
      { ordem: "6100280891", nf: "2580527", serie: "3", dff: "8101307006", destino: "SAO RAIMUNDO NONATO/PI", peso: 20.41, frete: 9.8 },
      { ordem: "6100280891", nf: "2580542", serie: "3", dff: "8101306997", destino: "TIMON/MA", peso: 4563.465, frete: 1277.77 },
      { ordem: "6100280891", nf: "2580543", serie: "3", dff: "8101307002", destino: "TERESINA/PI", peso: 625.8, frete: 175.23 },
    ]);
    expect(espelhoProblem(f)).toBeNull();
  });

  it("recusa arquivo cuja soma não bate com o total ou que não é espelho", () => {
    expect(espelhoProblem(parseEspelho(TEXT.replace("1.462,80", "1.500,00")))).toMatch(/não bate/);
    expect(espelhoProblem(parseEspelho("Relatório qualquer"))).toMatch(/não foi reconhecido/);
  });

  it("altera só o frete divergente e ainda aberto, e adiciona o DFF que falta", () => {
    const plan = planEspelho(parseEspelho(TEXT).entries, [
      { id: "a", numero: "2580527", frete: 14.9, locked: false, dff: "" },
      { id: "b", numero: "2580542", frete: 1277.77, locked: false, dff: "8101306997" },
    ]);
    expect(plan.frete).toEqual([{ id: "a", numero: "2580527", de: 14.9, para: 9.8 }]);
    expect(plan.dff).toEqual([{ id: "a", numero: "2580527", dff: "8101307006" }]);
    expect(plan.naoEncontradas.map((e) => e.nf)).toEqual(["2580543"]);
  });

  it("não altera frete sem cálculo nem já enviado para cobrança, mas grava o DFF", () => {
    const plan = planEspelho(parseEspelho(TEXT).entries, [
      { id: "a", numero: "2580527", frete: null, locked: false, dff: "" },
      { id: "b", numero: "2580542", frete: 1000, locked: true, dff: "" },
      { id: "c", numero: "2580543", frete: 175.23, locked: true, dff: "" },
    ]);
    expect(plan.frete).toEqual([]);
    expect(plan.semCalculo.map((e) => e.nf)).toEqual(["2580527"]);
    expect(plan.bloqueadas.map((e) => e.nf)).toEqual(["2580542"]);
    expect(plan.dff.map((d) => d.id)).toEqual(["a", "b", "c"]);
  });

  it("remonta as linhas do PDF pela posição do texto", () => {
    expect(textLines([{ str: "9,80", x: 500, y: 100 }, { str: "17", x: 10, y: 100.5 }, { str: "ORDEM", x: 10, y: 300 }, { str: "2580527-3", x: 40, y: 99.8 }])).toEqual(["ORDEM", "17 2580527-3 9,80"]);
  });
});
