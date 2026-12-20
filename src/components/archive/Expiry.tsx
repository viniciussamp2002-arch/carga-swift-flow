import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { FileWarning } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/StatusBadge";
import { ALERT_STAGES, EXPIRY_CLASS, EXPIRY_LABEL, expiryStage, expiryText, fmtDay, isAlertStage, stageCounts, todayISO, type ExpiryAlert } from "@/lib/expiry";
import { useExpiryAlerts } from "@/hooks/useExpiryAlerts";
import { useAuth } from "@/hooks/useAuth";

/** Validity of one document: colour by the 45/30/15-day steps; a renewed document shows as replaced. */
export function ExpiryBadge({ validade, superseded = false }: { validade: string | null | undefined; superseded?: boolean }) {
  if (superseded) return <StatusBadge className={EXPIRY_CLASS.sem_validade}>Substituído</StatusBadge>;
  const today = todayISO();
  const stage = expiryStage(validade, today);
  return <StatusBadge className={EXPIRY_CLASS[stage]}>{isAlertStage(stage) ? expiryText(validade, today) : EXPIRY_LABEL[stage]}</StatusBadge>;
}

/** Summary of what is overdue or about to expire, with the list underneath. */
export function ExpiryPanel({ alerts, loading, error }: { alerts: ExpiryAlert[]; loading: boolean; error: boolean }) {
  const [only, setOnly] = useState<string>("");
  const counts = stageCounts(alerts);
  const shown = only ? alerts.filter((a) => a.stage === only) : alerts;
  return (
    <section aria-label="Avisos de vencimento" className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {ALERT_STAGES.map((s) => (
          <button key={s} type="button" aria-pressed={only === s} onClick={() => setOnly(only === s ? "" : s)}
            className={`rounded-md border p-3 text-left transition-shadow hover:shadow-md ${EXPIRY_CLASS[s]} ${only === s ? "ring-3 ring-ring" : ""}`}>
            <div className="font-mono text-2xl font-bold leading-none">{counts[s]}</div>
            <div className="mt-1 text-xs font-semibold">{EXPIRY_LABEL[s]}</div>
          </button>
        ))}
      </div>
      {error ? <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive-ink">Não foi possível carregar os avisos de vencimento. Recarregue a página.</div>
        : loading ? <div className="rounded-md border bg-card p-4 text-sm text-muted-foreground">Carregando avisos…</div>
        : shown.length === 0 ? <div className="rounded-md border bg-card p-4 text-sm text-muted-foreground">{alerts.length === 0 ? "Nada vencido nem vencendo nos próximos 45 dias." : "Nenhum aviso nesta faixa."}</div>
        : <div className="overflow-x-auto rounded-md border bg-card">
          <table className="table-erp w-full">
            <thead><tr><th>Situação</th><th>Documento</th><th>De quem</th><th>Validade</th></tr></thead>
            <tbody>{shown.map((a) => (
              <tr key={`${a.area}-${a.id}`}><td><ExpiryBadge validade={a.validade} /></td><td>{a.origem}</td><td>{a.dono}</td><td className="font-mono">{fmtDay(a.validade)}</td></tr>
            ))}</tbody>
          </table>
        </div>}
    </section>
  );
}

/** Header reminder: how many documents need attention in each area, linking to its panel. */
export function ExpiryBell() {
  const { canWrite, isAdmin } = useAuth();
  const { frota, rh } = useExpiryAlerts();
  const [open, setOpen] = useState(false);
  if (!canWrite) return null;
  const areas = [
    { to: "/frota" as const, label: "Controle de Frota", alerts: frota.alerts },
    ...(isAdmin ? [{ to: "/rh" as const, label: "RH/Administrativo", alerts: rh.alerts }] : []),
  ];
  const total = areas.reduce((s, a) => s + a.alerts.length, 0);
  const overdue = areas.some((a) => a.alerts.some((x) => x.stage === "vencido" || x.stage === "critico"));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="icon" variant="ghost" className="relative hover:bg-header-foreground/10 hover:text-header-foreground" aria-label={`Vencimentos de documentos: ${total} ${total === 1 ? "aviso" : "avisos"}`} title="Vencimentos de documentos">
          <FileWarning className="h-5 w-5" />
          {total > 0 && <span className={`absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full text-[10px] leading-4 font-bold ${overdue ? "bg-destructive text-destructive-foreground" : "bg-expiry-attention text-expiry-attention-foreground"}`}>{total}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-0 text-foreground">
        <div className="border-b px-3 py-2 text-sm font-semibold">Vencimentos de documentos</div>
        <div className="divide-y">
          {areas.map((a) => {
            const c = stageCounts(a.alerts);
            return (
              <Link key={a.to} to={a.to} search={{ tab: "avisos" }} onClick={() => setOpen(false)} className="block px-3 py-2 hover:bg-muted">
                <div className="flex items-center justify-between text-sm font-semibold"><span>{a.label}</span><span className="font-mono">{a.alerts.length}</span></div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {a.alerts.length === 0 ? <span className="text-xs text-muted-foreground">Tudo em dia</span>
                    : ALERT_STAGES.filter((s) => c[s] > 0).map((s) => <StatusBadge key={s} className={EXPIRY_CLASS[s]}>{c[s]} · {EXPIRY_LABEL[s].toLowerCase()}</StatusBadge>)}
                </div>
              </Link>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
