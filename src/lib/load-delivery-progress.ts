export type DeliveryProgressNote = {
  status?: string | null;
};

export type DeliveryProgress = {
  total: number;
  delivered: number;
  percent: number;
  complete: boolean;
};

/** Only office-confirmed deliveries count toward the load's circular progress. */
export function loadDeliveryProgress(notes: DeliveryProgressNote[] | null | undefined): DeliveryProgress {
  const rows = notes ?? [];
  const total = rows.length;
  const delivered = rows.filter((note) => note.status === "entregue").length;
  const percent = total === 0 ? 0 : Math.round((delivered / total) * 100);
  return { total, delivered, percent, complete: total > 0 && delivered === total };
}
