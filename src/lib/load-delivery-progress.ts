export type DeliveryProgressNote = {
  status?: string | null;
};

export type DeliveryProgress = {
  total: number;
  delivered: number;
  returned: number;
  percent: number;
  complete: boolean;
};

/** A note that went out and came back undelivered: it left the load, but the load still counts it as handled. */
export function canReturnNote(load: { status: string; situacao: string }, note: { status?: string | null }) {
  return load.situacao === "ativa" && ["em_rota", "finalizada"].includes(load.status) && note.status === "em_rota";
}

/**
 * Only office-confirmed deliveries count as delivered. Returned notes (`carga_retornos`) are no longer
 * linked to the load, so they are passed as a count: they stay in the total and close the load without
 * ever counting as a delivery.
 */
export function loadDeliveryProgress(notes: DeliveryProgressNote[] | null | undefined, returned = 0): DeliveryProgress {
  const rows = notes ?? [];
  const total = rows.length + returned;
  const delivered = rows.filter((note) => note.status === "entregue").length;
  const percent = total === 0 ? 0 : Math.round(((delivered + returned) / total) * 100);
  return { total, delivered, returned, percent, complete: total > 0 && delivered + returned === total };
}
