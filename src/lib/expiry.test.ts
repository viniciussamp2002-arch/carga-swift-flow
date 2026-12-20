import { describe, expect, it } from "vitest";
import { buildAlerts, daysUntil, expiryStage, expiryText, fmtDay, matchesExpiryFilter, stageCounts, supersededIds, todayISO } from "./expiry";

const today = "2026-12-20";
const plus = (n: number) => { const d = new Date(Date.UTC(2026, 11, 20 + n)); return d.toISOString().slice(0, 10); };

describe("prazos de alerta de vencimento (45, 30 e 15 dias)", () => {
  it("fica em dia com mais de 45 dias", () => expect(expiryStage(plus(46), today)).toBe("em_dia"));
  it("primeiro aviso aos 45 dias", () => { expect(expiryStage(plus(45), today)).toBe("atencao"); expect(expiryStage(plus(31), today)).toBe("atencao"); });
  it("pula para o aviso de 30 dias", () => { expect(expiryStage(plus(30), today)).toBe("moderado"); expect(expiryStage(plus(16), today)).toBe("moderado"); });
  it("aviso urgente aos 15 dias, inclusive no dia do vencimento", () => { expect(expiryStage(plus(15), today)).toBe("critico"); expect(expiryStage(today, today)).toBe("critico"); });
  it("vencido a partir do dia seguinte", () => expect(expiryStage(plus(-1), today)).toBe("vencido"));
  it("documento sem validade não gera aviso", () => { expect(expiryStage(null, today)).toBe("sem_validade"); expect(buildAlerts([{ id: "1", area: "rh", origem: "Contrato Social", dono: "Empresa", validade: null }], today)).toEqual([]); });
});

describe("contagem de dias e textos", () => {
  it("conta dias corridos atravessando o ano", () => expect(daysUntil("2027-01-04", today)).toBe(15));
  it("descreve o prazo", () => {
    expect(expiryText(today, today)).toBe("Vence hoje");
    expect(expiryText(plus(1), today)).toBe("Vence amanhã");
    expect(expiryText(plus(12), today)).toBe("Vence em 12 dias");
    expect(expiryText(plus(-3), today)).toBe("Vencido há 3 dias");
    expect(expiryText(plus(90), today)).toBe("Em dia");
  });
  it("mostra a data sem trocar o dia", () => expect(fmtDay("2026-12-20")).toBe("20/12/2026"));
  it("usa o calendário do aparelho", () => expect(todayISO(new Date(2026, 0, 5, 23, 30))).toBe("2026-01-05"));
});

describe("renovação e lista de avisos", () => {
  const docs = [
    { id: "velho", validade: "2026-01-10", k: "v1|crlv" },
    { id: "novo", validade: "2027-01-10", k: "v1|crlv" },
    { id: "outro", validade: "2026-01-10", k: "v2|crlv" },
    { id: "crv", validade: null, k: "v1|crv" },
  ];
  it("documento renovado deixa de avisar; o de outro veículo continua", () => expect([...supersededIds(docs, (d) => d.k)]).toEqual(["velho"]));
  it("ordena do mais urgente para o menos e conta por faixa", () => {
    const alerts = buildAlerts([
      { id: "a", area: "frota", origem: "CRLV", dono: "ABC1D23", validade: plus(40) },
      { id: "b", area: "frota", origem: "Tacógrafo", dono: "ABC1D23", validade: plus(-2) },
      { id: "c", area: "frota", origem: "Seguro", dono: "XYZ9K88", validade: plus(10) },
      { id: "d", area: "frota", origem: "CRLV", dono: "XYZ9K88", validade: plus(200) },
    ], today);
    expect(alerts.map((a) => a.id)).toEqual(["b", "c", "a"]);
    expect(stageCounts(alerts)).toEqual({ vencido: 1, critico: 1, moderado: 0, atencao: 1 });
  });
  it("filtro de situação ignora documento substituído", () => {
    expect(matchesExpiryFilter("vencido", true, "alerta")).toBe(false);
    expect(matchesExpiryFilter("vencido", true, "substituido")).toBe(true);
    expect(matchesExpiryFilter("moderado", false, "a_vencer")).toBe(true);
    expect(matchesExpiryFilter("em_dia", false, "alerta")).toBe(false);
  });
});
