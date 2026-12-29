/** Rancheiro pedidos standing in for their future notes in Agendamentos, a plan or an open load (pré-romaneio). Pure rules. */
export type ReservaNota = { id: string; numero?: string | null; recebida?: boolean | null };
export type PedidoReservado = {
  id: string; numero_pedido: string; cliente?: string | null; cnpj?: string | null; rota?: string | null; cidade?: string | null;
  peso?: number | string | null; valor?: number | string | null; m3?: number | string | null; status: string; romaneio_id?: string | null;
  agenda_cliente?: string | null; agenda_data?: string | null; agenda_obs?: string | null; planejamento_id?: string | null; carga_id?: string | null;
  planejamento?: { numero: string } | null; carga?: { numero: number | string } | null;
  pedido_notas?: { nota_id: string; notas_fiscais?: ReservaNota | null }[] | null;
};
export type SchedulingClient = { cnpj: string; nome: string; apelido?: string | null; ativo?: boolean; necessita_agendamento?: boolean };

const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
const num = (v: unknown) => Number(v || 0);
export const pedidoNotas = (p: PedidoReservado): ReservaNota[] => (p.pedido_notas ?? []).flatMap((v) => (v.notas_fiscais ? [v.notas_fiscais] : []));

/** Only open pedidos can be reserved: once fully billed the note itself is scheduled, planned or loaded. */
export const canReservePedido = (p: { status: string }) => p.status === "disponivel" || p.status === "parcial";

/** The pedido keeps its line until every billed note is physically available (the note then takes its place). */
export function pedidoPendente(p: PedidoReservado): boolean {
  if (p.status === "cancelado") return false;
  if (p.status !== "faturado") return true;
  const notas = pedidoNotas(p);
  return notas.length === 0 || notas.some((n) => !n.recebida);
}

export function pedidoSituacao(p: PedidoReservado): string {
  const nfs = pedidoNotas(p).map((n) => n.numero).filter(Boolean).join(", ");
  if (p.status === "faturado") return `Faturado${nfs ? ` (NF ${nfs})` : ""} — aguardando disponibilidade física`;
  if (p.status === "parcial") return `Parcialmente faturado${nfs ? ` (NF ${nfs})` : ""}`;
  return "Aguardando faturamento";
}

const active = (clients: SchedulingClient[]) => clients.filter((c) => c.ativo !== false && c.necessita_agendamento !== false);
export const clientLabel = (c: SchedulingClient) => (c.apelido ?? "").trim() || c.nome.trim();
/** Registered scheduling client of the pedido's CNPJ, when there is one. */
export function schedulingClientOf(cnpj: string | null | undefined, clients: SchedulingClient[]): SchedulingClient | null {
  const d = digits(cnpj);
  return d ? active(clients).find((c) => digits(c.cnpj) === d) ?? null : null;
}
/** Suggested names: registered scheduling clients, without repeats. */
export function agendaNameOptions(clients: SchedulingClient[]): string[] {
  return [...new Set(active(clients).map(clientLabel).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
/** Pre-fills the name only when every selected pedido points at the same registered client; never guesses between two. */
export function suggestAgendaName(pedidos: { cnpj?: string | null }[], clients: SchedulingClient[]): string {
  const names = new Set(pedidos.map((p) => { const c = schedulingClientOf(p.cnpj, clients); return c ? clientLabel(c) : ""; }));
  return names.size === 1 ? [...names][0]! : "";
}

export function pedidoTotals(pedidos: PedidoReservado[]) {
  return pedidos.reduce((a, p) => ({ n: a.n + 1, peso: a.peso + num(p.peso), valor: a.valor + num(p.valor), m3: a.m3 + num(p.m3) }), { n: 0, peso: 0, valor: 0, m3: 0 });
}

export const PEDIDO_PRINT_NOTE = "SÓ PEDIDO (ainda sem nota fiscal)";
/** Printed observation of a pedido line: always says it is only a pedido, then what the office wrote. */
export const pedidoPrintObs = (obs: (string | null | undefined)[]) =>
  [PEDIDO_PRINT_NOTE, ...new Set(obs.map((o) => (o ?? "").trim()).filter(Boolean))].join(" — ");

export const PEDIDO_FORNECEDOR_LABEL = "Rancheiro (pedido)";
/** Row for the Agendamentos table, shaped like a note schedule so filters, grouping, printing and export treat it the same way. */
export function pedidoAgendaRow(p: PedidoReservado) {
  const id = `pedido:${p.id}`;
  return {
    id, pedido: p, data_agendada: p.agenda_data ?? null, horario: null, protocolo: null, observacoes: p.agenda_obs ?? "",
    solicitado: true, agendado: true, entrada_realizada: false, status: "confirmado", status_recebimento: "aguardando_entrada",
    nota: {
      id, numero: `Pedido ${p.numero_pedido}`, numeros_agrupados: null, fornecedor: PEDIDO_FORNECEDOR_LABEL, cnpj_emissor: null,
      cliente: (p.agenda_cliente ?? "").trim() || (p.cliente ?? ""), cnpj_destinatario: null, cidade: p.cidade ?? "", uf: null as string | null,
      peso: num(p.peso), volumes: 0, valor: num(p.valor), data_chegada: null, status: "disponivel", recebida: true, entregas: [],
      carga_id: p.carga_id ?? null, planejamento_id: p.planejamento_id ?? null, romaneio_id: null,
      cargas: p.carga ? { numero: p.carga.numero } : null, planejamento: p.planejamento ?? null, romaneio: null,
    },
  };
}
