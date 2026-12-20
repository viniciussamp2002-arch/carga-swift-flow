import { loadDeliveryProgress, type DeliveryProgressNote } from "@/lib/load-delivery-progress";

/** Compact horizontal bar that fits the table cell: the fill shows the percentage and the adjacent count shows exact notes. */
export function LoadDeliveryProgress({ notes, returned = 0 }: { notes: DeliveryProgressNote[] | null | undefined; returned?: number }) {
  const progress = loadDeliveryProgress(notes, returned);
  // Returned without delivery or refused by the client: both left the load without counting as a delivery.
  const retornos = progress.returned ? `${progress.returned} ${progress.returned === 1 ? "voltou" : "voltaram"}` : "";
  const label = progress.total === 0
    ? "Nenhuma nota nesta carga"
    : `${progress.delivered} de ${progress.total} notas entregues${retornos ? ` e ${retornos} (retorno ou recusa)` : ""} (${progress.percent}%)`;

  return (
    <div className="inline-flex items-center gap-2 align-middle" role="img" aria-label={label} title={label}>
      <div className="h-2 w-24 shrink-0 overflow-hidden rounded-full bg-muted-foreground/25" aria-hidden="true">
        <div className={`h-full rounded-full ${progress.complete ? "bg-success" : "bg-primary"}`} style={{ width: `${progress.percent}%` }} />
      </div>
      <div className="flex items-center gap-1 text-xs leading-tight whitespace-nowrap">
        <span className="w-9 text-right font-bold tabular-nums">{progress.percent}%</span>
        <span className="font-semibold tabular-nums">{progress.delivered}/{progress.total}</span>
        <span className="text-muted-foreground">entregas</span>
        {retornos && <span className="text-warning-tint-foreground">· {retornos}</span>}
      </div>
    </div>
  );
}
