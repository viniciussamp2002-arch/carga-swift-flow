import { loadDeliveryProgress, type DeliveryProgressNote } from "@/lib/load-delivery-progress";

const RADIUS = 16;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Compact circular indicator: the ring shows the percentage and the adjacent count shows exact notes. */
export function LoadDeliveryProgress({ notes, returned = 0 }: { notes: DeliveryProgressNote[] | null | undefined; returned?: number }) {
  const progress = loadDeliveryProgress(notes, returned);
  const retornos = progress.returned ? `${progress.returned} ${progress.returned === 1 ? "retorno" : "retornos"}` : "";
  const label = progress.total === 0
    ? "Nenhuma nota nesta carga"
    : `${progress.delivered} de ${progress.total} notas entregues${retornos ? ` e ${retornos}` : ""} (${progress.percent}%)`;

  return (
    <div className="inline-flex items-center gap-2 align-middle" role="img" aria-label={label} title={label}>
      <div className={`load-delivery-progress-ring relative h-7 w-7 shrink-0 ${progress.complete ? "text-success" : "text-primary"}`}>
        <svg viewBox="0 0 40 40" className="h-full w-full -rotate-90" aria-hidden="true">
          <circle cx="20" cy="20" r={RADIUS} fill="none" stroke="currentColor" strokeWidth="4" className="text-muted" opacity="0.35" />
          <circle
            cx="20"
            cy="20"
            r={RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - progress.percent / 100)}
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-[8px] font-bold tabular-nums text-foreground">
          {progress.percent}%
        </span>
      </div>
      <div className="flex items-center gap-1 text-xs leading-tight whitespace-nowrap">
        <span className="font-semibold tabular-nums">{progress.delivered}/{progress.total}</span>
        <span className="text-muted-foreground">entregas</span>
        {retornos && <span className="text-warning-foreground">· {retornos}</span>}
      </div>
    </div>
  );
}
