import { expect, it } from "vitest";
import { manualFreightChange, parseMoneyBR, groupFreightRows, buildFreightSummary, currentFreightValue, financeSummary, loadOperationalExpenses, type FreightFinance, type FreightNote } from "./finance-summary";

it("aggregates each NF once and distinguishes projected from approved freight", () => {
  expect(financeSummary([{ id: "a", grupo: "Fornecedor A", valor: 50, previsao: true }, { id: "a", grupo: "Fornecedor A", valor: 50, previsao: true }, { id: "b", grupo: "Fornecedor A", valor: 65, previsao: false }])).toEqual([{ grupo: "Fornecedor A", notas: 2, previsto: 50, aprovado: 65 }]);
});
it("missing financial parameters do not become invented amounts", () => { expect(financeSummary([{ id: "a", grupo: "Carga A", valor: null, previsao: true }])[0]?.previsto).toBe(0); });

const note = (id: string, supplier = "Fornecedor A", status = "disponivel"): FreightNote => ({ id, numero: `NF-${id}`, fornecedor: supplier, cnpj_emissor: "12.345.678/0001-90", cliente: "Cliente", cidade: "Teresina", uf: "PI", peso: 10, volumes: 2, status });
const finance = (id: string, total: number | null): FreightFinance => ({ nota_fiscal_id: id, valor_frete: total ?? 0, previsao: true, calculos_frete: { total, situacao: total == null ? "sem_tabela" : "pre_calculado" } });

it("counts a duplicated fiscal note only once, including client grouping selections", () => {
  const summary = buildFreightSummary([note("a"), note("a"), note("b")], [finance("a", 100), finance("b", 50)]);
  expect(summary.notas).toBe(3 - 1);
  expect(summary.total).toBe(150);
  expect(summary.peso).toBe(20);
  expect(summary.volumes).toBe(4);
});

it("marks a null calculation as pending instead of adding its financial zero fallback", () => {
  expect(currentFreightValue(finance("a", null))).toBeNull();
  const summary = buildFreightSummary([note("a"), note("b")], [finance("a", null), finance("b", 75)]);
  expect(summary.pendentes).toBe(1);
  expect(summary.total).toBe(75);
  expect(summary.fornecedores[0]?.pendentes).toBe(1);
});

it("delivered freight is a portion of the load total, never additional revenue", () => {
  const summary = buildFreightSummary([note("a", "Fornecedor A", "entregue"), note("b", "Fornecedor A", "em_rota")], [finance("a", 100), finance("b", 50)]);
  expect(summary.total).toBe(150);
  expect(summary.entregue).toBe(100);
  expect(summary.naoEntregue).toBe(50);
  expect(summary.entregue + summary.naoEntregue).toBe(summary.total);
});

it("groups different spellings of the same supplier by emitter CNPJ", () => {
  const other = { ...note("b", "FORNECEDOR A LTDA"), cnpj_emissor: "12345678000190" };
  const summary = buildFreightSummary([note("a"), other], [finance("a", 100), finance("b", 50)]);
  expect(summary.fornecedores).toHaveLength(1);
  expect(summary.fornecedores[0]?.notas).toBe(2);
});

it("removing a note from the selection recomputes supplier and general totals", () => {
  const all = buildFreightSummary([note("a"), note("b")], [finance("a", 100), finance("b", 50)]);
  const remaining = buildFreightSummary([note("a")], [finance("a", 100), finance("b", 50)]);
  expect(all.total).toBe(150);
  expect(remaining.total).toBe(100);
  expect(remaining.notas).toBe(1);
});

it("recovers unloading once from map lines and does not add its saved snapshot again", () => {
  const carga = { mapa_modo: "individual", mapa_layout: [{ id: "g", descricao: "Cliente", notas: ["a"], valor_unit: 35 }], mapa_registro: { total_descarga: 999, diarias: 150, valor_combustivel: 850 } };
  const expenses = loadOperationalExpenses(carga, [note("a")], 7580);
  expect(expenses.descarga).toBe(70);
  expect(expenses.total).toBe(1070);
  expect(expenses.resultado).toBe(6510);
  expect(expenses.faltantes).toEqual([]);
});

it("labels the result partial when an expense or freight calculation is missing", () => {
  const expenses = loadOperationalExpenses({ mapa_modo: "individual", mapa_layout: [], mapa_registro: {} }, [note("a")], 100);
  expect(expenses.faltantes).toEqual(["descarga", "diárias", "combustível"]);
  expect(expenses.resultado).toBe(100);
});

it("shows grouped notes as one line with the summed freight and keeps ungrouped notes apart", () => {
  const summary = buildFreightSummary([note("a"), note("b"), note("c"), note("d")], [finance("a", 249.7), finance("b", 395.39), finance("c", 134.89), finance("d", null)]);
  const groups: Record<string, string> = { a: "g1", b: "g1", d: "g2" };
  const lines = groupFreightRows(summary.notes, id => groups[id]);
  expect(lines.map(line => line.rows.map(row => row.id))).toEqual([["a", "b"], ["c"], ["d"]]);
  expect(lines[0]).toMatchObject({ frete: 645.09, peso: 20, volumes: 4, pendentes: 0 });
  expect(lines[1]?.frete).toBe(134.89);
  expect(lines[2]).toMatchObject({ frete: null, pendentes: 1 });
  expect(lines.reduce((sum, line) => sum + (line.frete ?? 0), 0)).toBeCloseTo(summary.total, 2);
});
it("sums only the calculated notes of a group and flags the pending ones", () => {
  const summary = buildFreightSummary([note("a"), note("b")], [finance("a", 100), finance("b", null)]);
  expect(groupFreightRows(summary.notes, () => "g1")[0]).toMatchObject({ frete: 100, pendentes: 1 });
});

it("a hand-typed freight replaces the calculated value and keeps the calculated one for reference", () => {
  const changed: FreightFinance = { ...finance("a", 249.7), valor_frete: 250, valor_manual: 250 };
  expect(currentFreightValue(changed)).toBe(250);
  expect(manualFreightChange(changed)).toEqual({ calculado: 249.7, manual: 250 });
  expect(manualFreightChange(finance("a", 249.7))).toBeNull();
  expect(buildFreightSummary([note("a"), note("b")], [changed, finance("b", 50)]).total).toBe(300);
});

it("a manual value never turns a pending calculation into an amount", () => {
  const pending: FreightFinance = { ...finance("a", null), valor_frete: 250, valor_manual: 250 };
  expect(currentFreightValue(pending)).toBeNull();
  expect(manualFreightChange(pending)).toBeNull();
});

it("reads typed amounts in Brazilian format and rejects invalid ones", () => {
  expect(parseMoneyBR("249,70")).toBe(249.7);
  expect(parseMoneyBR("R$ 1.234,56")).toBe(1234.56);
  expect(parseMoneyBR("1.234")).toBe(1234);
  expect(parseMoneyBR("249.7")).toBe(249.7);
  expect(parseMoneyBR("")).toBeNull();
  expect(parseMoneyBR("-5")).toBeNull();
  expect(parseMoneyBR("abc")).toBeNull();
});
