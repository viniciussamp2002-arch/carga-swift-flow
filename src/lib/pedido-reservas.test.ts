import { describe, expect, it } from "vitest";
import { agendaNameOptions, canReservePedido, pedidoAgendaRow, pedidoPendente, pedidoSituacao, pedidoTotals, suggestAgendaName } from "./pedido-reservas";
import { scheduleStage } from "./agenda";

const clients = [
  { cnpj: "11.111.111/0001-11", nome: "ASSAI ATACADISTA SA", apelido: "Assaí", ativo: true, necessita_agendamento: true },
  { cnpj: "22222222000122", nome: "MATEUS SUPERMERCADOS", apelido: "", ativo: true, necessita_agendamento: true },
  { cnpj: "33333333000133", nome: "SEM AGENDA", apelido: "X", ativo: true, necessita_agendamento: false },
];
const ped = (o: object) => ({ id: "p1", numero_pedido: "100", status: "disponivel", ...o });

describe("pedidos do Rancheiro antes do faturamento", () => {
  it("suggests only registered scheduling clients as names", () => {
    expect(agendaNameOptions(clients)).toEqual(["Assaí", "MATEUS SUPERMERCADOS"]);
  });
  it("pre-fills the name when all selected pedidos are of the same scheduling CNPJ, and never guesses otherwise", () => {
    expect(suggestAgendaName([{ cnpj: "11111111000111" }, { cnpj: "11.111.111/0001-11" }], clients)).toBe("Assaí");
    expect(suggestAgendaName([{ cnpj: "11111111000111" }, { cnpj: "22222222000122" }], clients)).toBe("");
    expect(suggestAgendaName([{ cnpj: "33333333000133" }], clients)).toBe("");
  });
  it("a pedido sent to Agendamentos enters already as Agendado", () => {
    const row = pedidoAgendaRow(ped({ agenda_cliente: "Assaí", agenda_data: "2027-01-10", peso: 1200 }));
    expect(scheduleStage(row, row.nota.status)).toBe("agendado");
    expect(row.nota.numero).toBe("Pedido 100");
    expect(row.nota.cliente).toBe("Assaí");
    expect(row.data_agendada).toBe("2027-01-10");
  });
  it("the pedido keeps its line until billed and physically available, then the note takes its place", () => {
    expect(pedidoPendente(ped({}))).toBe(true);
    expect(pedidoPendente(ped({ status: "parcial", pedido_notas: [{ nota_id: "n", notas_fiscais: { id: "n", recebida: true } }] }))).toBe(true);
    expect(pedidoPendente(ped({ status: "faturado", pedido_notas: [{ nota_id: "n", notas_fiscais: { id: "n", recebida: false } }] }))).toBe(true);
    expect(pedidoPendente(ped({ status: "faturado", pedido_notas: [{ nota_id: "n", notas_fiscais: { id: "n", recebida: true } }] }))).toBe(false);
    expect(pedidoPendente(ped({ status: "cancelado" }))).toBe(false);
  });
  it("only open pedidos can be attached", () => {
    expect(["disponivel", "parcial", "faturado", "cancelado"].map((status) => canReservePedido({ status }))).toEqual([true, true, false, false]);
  });
  it("describes the billing situation and sums the pré-romaneio", () => {
    expect(pedidoSituacao(ped({}))).toBe("Aguardando faturamento");
    expect(pedidoSituacao(ped({ status: "parcial", pedido_notas: [{ nota_id: "n", notas_fiscais: { id: "n", numero: "55" } }] }))).toBe("Parcialmente faturado (NF 55)");
    expect(pedidoTotals([ped({ peso: "100.5", valor: 10, m3: 1 }), ped({ peso: 50, valor: 5, m3: 0.5 })])).toEqual({ n: 2, peso: 150.5, valor: 15, m3: 1.5 });
  });
});
