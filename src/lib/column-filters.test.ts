import { describe, expect, it } from "vitest";
import { addColumnSort, applyColumnFilters, cascadeOptions, parseColumnSort, sortRows } from "./column-filters";

const rows = [
  { t: "1", nf: "100", f: "ITAMBÉ" }, { t: "1", nf: "101", f: "BELA VISTA" },
  { t: "2", nf: "200", f: "ITAMBÉ" }, { t: "2", nf: "201", f: "ITAMBÉ" },
];
const get = { t: (r: any) => r.t, nf: (r: any) => r.nf, f: (r: any) => r.f };

describe("cascadeOptions", () => {
  it("lista no filtro de NF apenas as notas do transporte já filtrado", () => {
    const r = cascadeOptions(rows, { t: ["1"] }, get, "nf");
    expect(r.options.map((o) => o.value)).toEqual(["100", "101"]);
    expect(r.total).toBe(2);
  });
  it("conta registros por opção respeitando os outros filtros", () => {
    const r = cascadeOptions(rows, { t: ["2"] }, get, "f");
    expect(r.options).toEqual([{ value: "ITAMBÉ", count: 2 }]);
  });
  it("a própria coluna não restringe suas opções", () => {
    expect(cascadeOptions(rows, { t: ["1"] }, get, "t").options.map((o) => o.value)).toEqual(["1", "2"]);
  });
  it("seleção múltipla combina valores da mesma coluna", () => {
    expect(applyColumnFilters(rows, { nf: ["100", "200"] }, get)).toHaveLength(2);
  });
});

describe("ordenação acumulada por coluna", () => {
  const notes = [
    { id: 1, cliente: "RMC-Kennedy", cidade: "Teresina", peso: 20 },
    { id: 2, cliente: "Outro cliente", cidade: "Teresina", peso: 30 },
    { id: 3, cliente: "RMC-Kennedy", cidade: "Teresina", peso: 10 },
    { id: 4, cliente: "RMC-Kennedy", cidade: "Picos", peso: 5 },
  ];
  const getters = { cliente: (n: typeof notes[number]) => n.cliente, cidade: (n: typeof notes[number]) => n.cidade };
  it("Cliente crescente seguido de Cidade crescente mantém RMC-Kennedy junto", () => {
    const sort = addColumnSort(addColumnSort(null, "cliente", "asc"), "cidade", "asc");
    expect(sortRows(notes, sort, getters).map(n => n.id)).toEqual([2, 4, 1, 3]);
  });
  it("Cidade seguida de Cliente mantém os clientes juntos dentro de Teresina", () => {
    const sort = addColumnSort(addColumnSort(null, "cidade", "asc"), "cliente", "asc");
    expect(sortRows(notes, sort, getters).map(n => n.id)).toEqual([4, 2, 1, 3]);
  });
  it("trocar a direção não muda a prioridade nem duplica a coluna", () => {
    const sort = addColumnSort(addColumnSort(addColumnSort(null, "cliente", "asc"), "cidade", "asc"), "cliente", "desc");
    expect(sort).toEqual({ key: "cliente", dir: "desc", then: [{ key: "cidade", dir: "asc" }] });
    expect(sortRows(notes, sort, getters).map(n => n.id)).toEqual([4, 1, 3, 2]);
  });
  it("terceiro nível numérico desempata sem alterar as seleções e sem modificar os dados", () => {
    const sort = addColumnSort(addColumnSort(addColumnSort(null, "cliente", "asc"), "cidade", "asc"), "peso", "desc");
    const filtered = applyColumnFilters(notes, { cliente: ["RMC-Kennedy"] }, getters);
    expect(sortRows(filtered, sort, getters, { peso: n => n.peso }).map(n => n.id)).toEqual([4, 1, 3]);
    expect(notes.map(n => n.id)).toEqual([1, 2, 3, 4]);
  });
  it("a primeira escolha substitui somente a sequência automática e limpar restaura a sequência original", () => {
    expect(addColumnSort({ key: "carga", dir: "desc", default: true }, "cliente", "asc")).toEqual({ key: "cliente", dir: "asc" });
    expect(sortRows(notes, null, getters)).toBe(notes);
  });
  it("preserva níveis na URL e aceita URLs antigas e níveis inválidos", () => {
    const sort = addColumnSort(addColumnSort(null, "cliente", "asc"), "cidade", "asc");
    expect(parseColumnSort(JSON.parse(JSON.stringify(sort)))).toEqual(sort);
    expect(parseColumnSort({ key: "cliente", dir: "asc" })).toEqual({ key: "cliente", dir: "asc" });
    expect(parseColumnSort({ key: "cliente", dir: "asc", then: [null, { key: "cidade", dir: "invalid" }] })).toEqual({ key: "cliente", dir: "asc" });
    expect(parseColumnSort("invalid")).toBeNull();
  });
});
