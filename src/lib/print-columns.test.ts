import { describe, expect, it } from "vitest";
import { pickTable, resolvePrintColumns } from "./print-columns";
import { totalsRowHtml } from "./print-report";

const all = [{ key: "nf", label: "NF" }, { key: "cliente", label: "Cliente" }, { key: "peso", label: "Peso" }];
describe("resolvePrintColumns", () => {
  it("mantém a ordem da tabela e ignora colunas que não existem mais", () => expect(resolvePrintColumns(all, ["peso", "antiga", "nf"])).toEqual(["nf", "peso"]));
  it("sem escolha usa o padrão; sem padrão usa todas", () => {
    expect(resolvePrintColumns(all, null, ["cliente"])).toEqual(["cliente"]);
    expect(resolvePrintColumns(all, [], undefined)).toEqual(["nf", "cliente", "peso"]);
  });
});
describe("pickTable", () => {
  const table = { head: ["NF", "Cliente", "Peso"], rows: [["1", "A", "10"], ["2", "B", "20"]], right: [2], widths: [20, 60, 20], fit: 0 };
  it("imprime só as colunas escolhidas, realinhando números e larguras", () => {
    expect(pickTable(["nf", "cliente", "peso"], ["nf", "peso"], table)).toEqual({ head: ["NF", "Peso"], rows: [["1", "10"], ["2", "20"]], right: [1], widths: [50, 50], fit: 0 });
  });
  it("remove o ajuste da coluna de NF quando ela não é impressa", () => {
    const r = pickTable(["nf", "cliente", "peso"], ["cliente"], table);
    expect(r.fit).toBeUndefined();
    expect(r.right).toEqual([]);
    expect(r.widths).toEqual([100]);
  });
  it("total fica embaixo da própria coluna e some quando a coluna não é impressa", () => {
    const t = { ...table, totals: ["", "", "30"] };
    expect(pickTable(["nf", "cliente", "peso"], ["nf", "peso"], t).totals).toEqual(["", "30"]);
    expect(pickTable(["nf", "cliente", "peso"], ["nf", "cliente"], t).totals).toEqual(["", ""]);
    expect(totalsRowHtml(["", "30"], [1])).toBe('<tr class="tot"><td><b>TOTAL</b></td><td class="r"><b>30</b></td></tr>');
    expect(totalsRowHtml(["", ""])).toBe("");
  });
  it("nunca imprime uma tabela vazia", () => expect(pickTable(["nf", "cliente", "peso"], [], table).head).toEqual(["NF", "Cliente", "Peso"]));
});
