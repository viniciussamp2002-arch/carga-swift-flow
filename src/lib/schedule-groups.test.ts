import { describe, expect, it } from "vitest";
import { groupSchedules, manualScheduleGroupError, triState } from "./schedule-groups";
const r = (id: string, d: string | null, cnpj: string, forn = "A") => ({ id, data_agendada: d, nota: { cnpj_destinatario: cnpj, cliente: "X", fornecedor: forn } });
describe("groupSchedules", () => {
  it("keeps individual imports separate even for the same client/supplier/date", () => {
    const out = groupSchedules([r("1", "2026-12-02", "11"), r("2", "2026-12-01", "11"), r("3", "2026-12-02", "11"), r("4", null, "11")]);
    const rows = out.filter((e) => !e.header) as any[];
    expect(rows.map((g) => g.rows.map((x: any) => x.id))).toEqual([["2"], ["1"], ["3"], ["4"]]);
    expect(out.filter((e) => e.header).map((e: any) => e.date)).toEqual(["2026-12-01", "2026-12-02", null]);
  });
  it("keeps different suppliers apart", () => {
    expect(groupSchedules([r("1", "2026-12-02", "11", "A"), r("2", "2026-12-02", "11", "B")]).filter((e) => !e.header)).toHaveLength(2);
  });
  it("preserves an import group without merging a different import", () => {
    const rows = ["1", "2", "3"].map((id) => ({ ...r(id, "2026-12-02", "11"), nota: { ...r(id, null, "11").nota, grupo_importacao: id === "3" ? "other" : "batch" } }));
    expect(groupSchedules(rows).filter((g) => !g.header).map((g) => g.rows.map((x) => x.id))).toEqual([["1", "2"], ["3"]]);
  });
  it("groups only by explicit manual choice and can split an imported note", () => {
    const rows = ["1", "2", "3"].map((id) => ({ ...r(id, "2026-12-02", "11"), grupo_exibicao: id === "3" ? "individual" : "chosen", nota: { ...r(id, null, "11").nota, grupo_importacao: "batch" } }));
    expect(groupSchedules(rows).filter((g) => !g.header).map((g) => g.rows.map((x) => x.id))).toEqual([["1", "2"], ["3"]]);
  });
  it("rejects manual grouping across clients, suppliers or dates", () => {
    const a = r("1", "2026-12-02", "11");
    expect(manualScheduleGroupError([a])).toMatch(/duas notas/);
    expect(manualScheduleGroupError([a, r("2", a.data_agendada, "22")])).toMatch(/cliente e fornecedor/);
    expect(manualScheduleGroupError([a, r("2", a.data_agendada, "11", "B")])).toMatch(/cliente e fornecedor/);
    expect(manualScheduleGroupError([a, r("2", "2026-12-03", "11")])).toMatch(/mesma data/);
    expect(manualScheduleGroupError([a, r("2", a.data_agendada, "11")])).toBeNull();
  });
  it("reports partial state", () => { expect(triState([true, false])).toBe("indeterminate"); expect(triState([true, true])).toBe(true); expect(triState([false])).toBe(false); });
  it("leaves existing pedido presentation unchanged and never mixes it with fiscal notes", () => {
    const out = groupSchedules([{ ...r("1", null, "11"), pedido: {} }, { ...r("2", null, "11"), pedido: {} }, r("3", null, "11")]);
    expect(out.filter((g) => !g.header).map((g) => g.rows.map((x) => x.id))).toEqual([["1", "2"], ["3"]]);
  });
});
