import { Bell } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { STAGE_CLASS, STAGE_LABEL, type ScheduleStage } from "@/lib/agenda";

/** Scheduling reminder of the Agendamentos screen: only how many pending notes are in each step, never a list of notes. */
export function AgendaBell({ counts, onPick }: { counts: { stage: ScheduleStage; n: number }[]; onPick: (stage: ScheduleStage) => void }) {
  const pending = counts[0]?.n ?? 0;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline" className="relative h-9" aria-label="Lembretes de Agendamento">
          <Bell className="h-4 w-4" /><span className="ml-1">Lembretes</span>
          {pending > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] leading-4 font-bold">{pending}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-0 text-foreground">
        <div className="px-3 py-2 border-b text-sm font-semibold">Notas ainda não entregues</div>
        <div className="divide-y">
          {counts.map((c) => (
            <button key={c.stage} type="button" className="flex w-full items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-muted" title="Mostrar só estas notas" onClick={() => onPick(c.stage)}>
              <span className={`rounded border px-2 py-0.5 text-xs font-semibold ${STAGE_CLASS[c.stage]}`}>{STAGE_LABEL[c.stage]}</span>
              <span className="font-mono text-base font-bold">{c.n}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
