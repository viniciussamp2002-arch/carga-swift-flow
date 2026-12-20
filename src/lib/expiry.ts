/** Validity alerts shared by Controle de Frota and RH/Administrativo: warn at 45, 30 and 15 days, then overdue. */
export type ExpiryStage = "vencido" | "critico" | "moderado" | "atencao" | "em_dia" | "sem_validade";

export const ALERT_DAYS = { atencao: 45, moderado: 30, critico: 15 } as const;

export const EXPIRY_LABEL: Record<ExpiryStage, string> = {
  vencido: "Vencido",
  critico: "Vence em até 15 dias",
  moderado: "Vence em até 30 dias",
  atencao: "Vence em até 45 dias",
  em_dia: "Em dia",
  sem_validade: "Sem validade",
};

export const EXPIRY_CLASS: Record<ExpiryStage, string> = {
  vencido: "bg-destructive text-destructive-foreground border-destructive",
  critico: "bg-destructive/15 text-destructive-ink border-destructive/40",
  moderado: "bg-expiry-moderate/20 text-expiry-moderate-foreground border-expiry-moderate/50",
  atencao: "bg-expiry-attention/25 text-expiry-attention-foreground border-expiry-attention/60",
  em_dia: "bg-success/15 text-success-ink border-success/30",
  sem_validade: "bg-muted text-muted-foreground border-border",
};

/** Today's date (yyyy-mm-dd) on the device's own calendar, not UTC. */
export function todayISO(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

function dayNumber(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  return Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000);
}

/** Whole days until the due date: 0 on the due date itself, negative after it. */
export function daysUntil(validade: string | null | undefined, today: string): number | null {
  if (!validade) return null;
  const a = dayNumber(validade);
  const b = dayNumber(today);
  return a === null || b === null ? null : a - b;
}

export function expiryStage(validade: string | null | undefined, today: string): ExpiryStage {
  const d = daysUntil(validade, today);
  if (d === null) return "sem_validade";
  if (d < 0) return "vencido";
  if (d <= ALERT_DAYS.critico) return "critico";
  if (d <= ALERT_DAYS.moderado) return "moderado";
  if (d <= ALERT_DAYS.atencao) return "atencao";
  return "em_dia";
}

export const isAlertStage = (s: ExpiryStage) => s !== "em_dia" && s !== "sem_validade";

export function expiryText(validade: string | null | undefined, today: string): string {
  const d = daysUntil(validade, today);
  if (d === null) return "Sem validade";
  if (d < 0) return d === -1 ? "Vencido há 1 dia" : `Vencido há ${-d} dias`;
  if (d === 0) return "Vence hoje";
  if (d === 1) return "Vence amanhã";
  return d <= ALERT_DAYS.atencao ? `Vence em ${d} dias` : "Em dia";
}

/** A date-only value shown as dd/mm/aaaa without shifting a day by time zone. */
export function fmtDay(iso: string | null | undefined): string {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "—";
}

/**
 * Ids of documents already replaced by a renewal: another document of the same owner and kind with a later due date.
 * A replaced document stays in the archive but stops raising alerts.
 */
export function supersededIds<T extends { id: string; validade: string | null }>(rows: T[], key: (r: T) => string): Set<string> {
  const latest = new Map<string, string>();
  for (const r of rows) {
    if (!r.validade) continue;
    const k = key(r);
    const cur = latest.get(k);
    if (!cur || r.validade > cur) latest.set(k, r.validade);
  }
  const out = new Set<string>();
  for (const r of rows) {
    if (!r.validade) continue;
    const top = latest.get(key(r));
    if (top && r.validade < top) out.add(r.id);
  }
  return out;
}

export type ExpiryItem = { id: string; area: "frota" | "rh"; origem: string; dono: string; validade: string | null };
export type ExpiryAlert = ExpiryItem & { validade: string; stage: ExpiryStage; days: number };

/** Only what needs attention, most urgent first. */
export function buildAlerts(items: ExpiryItem[], today: string): ExpiryAlert[] {
  const out: ExpiryAlert[] = [];
  for (const it of items) {
    const stage = expiryStage(it.validade, today);
    const days = daysUntil(it.validade, today);
    if (!it.validade || days === null || !isAlertStage(stage)) continue;
    out.push({ ...it, validade: it.validade, stage, days });
  }
  return out.sort((a, b) => a.days - b.days || a.dono.localeCompare(b.dono, "pt-BR"));
}

export const ALERT_STAGES = ["vencido", "critico", "moderado", "atencao"] as const;

export function stageCounts(alerts: { stage: ExpiryStage }[]): Record<(typeof ALERT_STAGES)[number], number> {
  const c = { vencido: 0, critico: 0, moderado: 0, atencao: 0 };
  for (const a of alerts) if (a.stage in c) c[a.stage as keyof typeof c] += 1;
  return c;
}

/** Filter used by the lists: "alerta" is anything overdue or inside the 45-day window. */
export function matchesExpiryFilter(stage: ExpiryStage, superseded: boolean, filter: string): boolean {
  if (!filter || filter === "todos") return true;
  if (filter === "substituido") return superseded;
  if (superseded) return false;
  if (filter === "alerta") return isAlertStage(stage);
  if (filter === "a_vencer") return stage === "critico" || stage === "moderado" || stage === "atencao";
  return stage === filter;
}
