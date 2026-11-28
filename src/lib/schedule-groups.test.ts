import { describe, expect, it } from "vitest";
import { groupSchedules, triState } from "./schedule-groups";
const r = (id: string, d: string | null, cnpj: string, forn = "A") => ({ id, data_agendada: d, nota: { cnpj_destinatario: cnpj, cliente: "X", fornecedor: forn } });
describe("groupSchedules", () => {
  it("joins same client/supplier/date in one row and never mixes dates", () => {
    const out = groupSchedules([r("1", "2026-12-02", "11"), r("2", "2026-12-01", "11"), r("3", "2026-12-02", "11"), r("4", null, "11")]);
    const rows = out.filter((e) => !e.header) as any[];
    expect(rows.map((g) => g.rows.map((x: any) => x.id))).toEqual([["2"], ["1", "3"], ["4"]]);
    expect(out.filter((e) => e.header).map((e: any) => e.date)).toEqual(["2026-12-01", "2026-12-02", null]);
  });
  it("keeps different suppliers apart", () => {
    expect(groupSchedules([r("1", "2026-12-02", "11", "A"), r("2", "2026-12-02", "11", "B")]).filter((e) => !e.header)).toHaveLength(2);
  });
  it("reports partial state", () => { expect(triState([true, false])).toBe("indeterminate"); expect(triState([true, true])).toBe(true); expect(triState([false])).toBe(false); });
});
