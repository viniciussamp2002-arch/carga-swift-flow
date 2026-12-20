import { describe, expect, it } from "vitest";
import { TOOLS, addDays, companyAlerts, greeting, isOfficeRole, snapshotText, teresinaNow, vehicleBoard, type SnapLoad, type SnapVehicle, type Snapshot } from "./assistant";

const car = (placa: string, situacao = "disponivel", capacidade = 14000): SnapVehicle => ({ placa, tipo: "Truck", modelo: null, capacidade, situacao, motorista: null });
const load = (numero: number, status: string, placa: string | null, saida: string | null = null): SnapLoad => ({ numero, status, placa, motorista: "JOSIMAR", saida, cidades: ["PICOS/PI"], notas: 4, entregues: 1, retornos: 0, peso: 5200 });
const base = (over: Partial<Snapshot> = {}): Snapshot => ({
  hoje: "2026-12-21", hora: "08:10", nome: "Vinicius Sousa", papeis: ["administrador"], veiculos: [], cargas: [], planejamentos: [],
  deposito: { notas: 0, peso: 0, cidades: [], aguardandoAgendamento: 0, romaneios: 0 }, agenda: [], recusas: [], ocorrencias: { total: 0, itens: [] }, entradas: [],
  pendencias: { canhotos: 0, fotosRecibo: 0 }, hojeFeito: { entregas: 0, recebidas: 0 }, cobrancas: { abertas: 0, total: 0, boletos: [] }, validade: [], lembretes: [], aprendizados: [], orientacoes: "", memoria: null, ...over,
});

describe("assistente — horário e saudação", () => {
  it("usa o dia de Teresina, não o do servidor", () => {
    expect(teresinaNow(new Date("2026-12-21T01:30:00Z"))).toEqual({ hoje: "2026-12-20", hora: "22:30" });
    expect(teresinaNow(new Date("2026-12-21T11:05:00Z"))).toEqual({ hoje: "2026-12-21", hora: "08:05" });
  });
  it("cumprimenta conforme a hora", () => {
    expect([greeting("08:00"), greeting("12:00"), greeting("17:59"), greeting("18:00")]).toEqual(["Bom dia", "Boa tarde", "Boa tarde", "Boa noite"]);
  });
  it("soma dias atravessando o mês", () => expect(addDays("2026-12-31", 1)).toBe("2027-01-01"));
});

describe("assistente — carros disponíveis", () => {
  it("carro em carga aberta fica ocupado; manutenção e inativo não contam como livres", () => {
    const b = vehicleBoard([car("AAA1A11"), car("BBB-2B22"), car("CCC3C33", "manutencao"), car("DDD4D44", "inativo"), car("EEE5E55", "em_rota")], [load(31, "em_rota", "bbb2b22"), load(32, "finalizada", "AAA1A11")]);
    expect(b.livres.map((v) => v.placa)).toEqual(["AAA1A11", "EEE5E55"]);
    expect(b.ocupados.map((o) => [o.v.placa, o.carga.numero])).toEqual([["BBB-2B22", 31]]);
    expect(b.manutencao.map((v) => v.placa)).toEqual(["CCC3C33"]);
  });
});

describe("assistente — avisos calculados pelo sistema", () => {
  it("sem pendências não avisa nada", () => expect(companyAlerts(base())).toEqual([]));
  it("agendamento vencido e de hoje sem sair são urgentes; o de amanhã sem carga é atenção", () => {
    const a = companyAlerts(base({ agenda: [
      { numero: "1", cliente: "A", cidade: "PICOS/PI", data: "2026-12-19", carga: null, emRota: false },
      { numero: "2", cliente: "B", cidade: "PICOS/PI", data: "2026-12-21", carga: 40, emRota: false },
      { numero: "3", cliente: "C", cidade: "PICOS/PI", data: "2026-12-21", carga: 41, emRota: true },
      { numero: "4", cliente: "D", cidade: "PICOS/PI", data: "2026-12-22", carga: null, emRota: false },
      { numero: "5", cliente: "E", cidade: "PICOS/PI", data: "2026-12-22", carga: 42, emRota: false },
    ] }));
    expect(a.map((x) => [x.nivel, x.texto.slice(0, 2)])).toEqual([["urgente", "1 "], ["urgente", "1 "], ["atencao", "1 "]]);
    expect(a[0]?.texto).toContain("data vencida");
    expect(a[2]?.texto).toContain("amanhã");
  });
  it("lembrete só avisa no dia ou depois", () => {
    const a = companyAlerts(base({ lembretes: [{ id: "a", texto: "ligar para o Paquetá", para_quando: "2026-12-21" }, { id: "b", texto: "futuro", para_quando: "2026-12-25" }, { id: "c", texto: "sem data", para_quando: null }, { id: "d", texto: "antigo", para_quando: "2026-12-18" }] }));
    expect(a.map((x) => x.texto)).toEqual(["Lembrete de hoje: ligar para o Paquetá", "Lembrete atrasado: antigo"]);
    expect(a.every((x) => x.nivel === "urgente")).toBe(true);
  });
  it("documento vencido é urgente, a vencer em 15 dias é atenção e os demais prazos não entram", () => {
    const v = (stage: "vencido" | "critico" | "moderado", days: number) => ({ id: stage, area: "frota" as const, origem: "CRLV", dono: "AAA1A11", validade: "2026-12-01", stage, days });
    const a = companyAlerts(base({ validade: [v("vencido", -3), v("critico", 9), v("moderado", 25)] }));
    expect(a.map((x) => [x.nivel, x.to])).toEqual([["urgente", "/frota"], ["atencao", "/frota"]]);
  });
  it("carga em rota só avisa depois de 5 dias; boleto vencido é urgente e perto de vencer é atenção", () => {
    const a = companyAlerts(base({
      cargas: [load(10, "em_rota", "A", "2026-12-15"), load(11, "em_rota", "B", "2026-12-16"), load(12, "separacao", "C", null)],
      cobrancas: { abertas: 3, total: 900, boletos: [{ titulo: "T1", fornecedor: "X", vencimento: "2026-12-20", valor: 300 }, { titulo: "T2", fornecedor: "X", vencimento: "2026-12-23", valor: 300 }, { titulo: "T3", fornecedor: "X", vencimento: null, valor: 300 }] },
    }));
    expect(a.map((x) => [x.nivel, x.to])).toEqual([["urgente", "/financeiro"], ["atencao", "/entregas"], ["atencao", "/financeiro"]]);
    expect(a[1]?.texto).toContain("#10");
    expect(a[1]?.texto).not.toContain("#11");
  });
  it("recusas, ocorrências e fotos pendentes viram avisos de atenção", () => {
    const a = companyAlerts(base({ recusas: [{ numero: "9", cliente: "A", cidade: "PICOS/PI", aguardando: true }], ocorrencias: { total: 2, itens: [] }, pendencias: { canhotos: 3, fotosRecibo: 1 } }));
    expect(a.map((x) => x.to)).toEqual(["/notas-devolucao", "/ocorrencias", "/entregas", "/recibos-descarga"]);
    expect(a.every((x) => x.nivel === "atencao")).toBe(true);
  });
});

describe("assistente — o que ela recebe", () => {
  it("o resumo mostra carros livres, depósito e quem pergunta", () => {
    const t = snapshotText(base({ veiculos: [car("AAA1A11"), car("BBB2B22", "disponivel", 0)], cargas: [load(31, "em_rota", "BBB2B22", "2026-12-20")], deposito: { notas: 12, peso: 8300, cidades: [{ cidade: "PICOS/PI", notas: 12, peso: 8300, agendada: "2026-12-22" }], aguardandoAgendamento: 2, romaneios: 1 } }));
    expect(t).toContain("CARROS LIVRES NO PÁTIO (1)");
    expect(t).toContain("AAA1A11 (Truck), leva 14.000 kg");
    expect(t).toContain("BBB2B22: carga #31 em rota");
    expect(t).toContain("PICOS/PI | 12 | 8.300 kg | 22/12");
    expect(t).toContain("Vinicius Sousa (administrador)");
  });
  it("só o escritório usa a assistente", () => {
    expect([isOfficeRole(["motorista"]), isOfficeRole([]), isOfficeRole(["motorista", "operacional"]), isOfficeRole(["consulta"])]).toEqual([false, false, true, true]);
  });
  it("as consultas exigem todos os campos, como a IA espera", () => {
    for (const t of TOOLS) expect(t.parameters.required).toEqual(Object.keys(t.parameters.properties));
  });
});
