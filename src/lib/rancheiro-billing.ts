import Decimal from "decimal.js";
import { billingLines, type BillingLine } from "./supplier-billing";

/** Rancheiro is charged per romaneio: one line per romaneio, sent by boleto. Freight stays calculated note by note. */
export const isRancheiroSupplier = (area: string | null | undefined) => area === "rancheiro";

export type RancheiroNote = { id: string; romaneioId: string | null; status: string | null; stage: string | null };

/**
 * One line per romaneio (a note without romaneio is its own line). A note fully returned is never charged,
 * so it does not hold the romaneio; any other note without delivery does.
 */
export function rancheiroLines<T>(rows: T[], note: (r: T) => RancheiroNote): BillingLine<T>[] {
  return billingLines(rows, {
    id: (r) => note(r).id,
    grupo: (r) => note(r).romaneioId,
    stage: (r) => { const n = note(r); return n.stage === null && n.status === "devolvida" ? "fora" : n.stage; },
  });
}

export type RancheiroReturn = { nota_origem_id: string | null; peso_devolvido: number | string | null; documental: string | null };
/** A return only discounts the freight after its weight is checked; until then the note cannot be charged. */
export const rancheiroReturnPending = (d: RancheiroReturn) => d.peso_devolvido === null || d.peso_devolvido === undefined || d.documental === "pendente";

export type RancheiroAmount = { peso: number; devolvido: number; liquido: number; frete: number | null; original: number | null; desconto: number };

/** Reads the return discount already applied by the freight calculation; nothing is recalculated here. */
export function rancheiroAmount(peso: unknown, frete: number | null, memoria: Record<string, unknown> | null | undefined): RancheiroAmount {
  const p = new Decimal(Number(peso) || 0);
  const dev = new Decimal(Number(memoria?.["peso_devolvido"]) || 0);
  const liquido = memoria?.["peso_liquido"] === null || memoria?.["peso_liquido"] === undefined ? Decimal.max(p.minus(dev), 0) : new Decimal(Number(memoria["peso_liquido"]) || 0);
  const rawOriginal = memoria?.["total_original"];
  const original = frete === null ? null : rawOriginal === null || rawOriginal === undefined || !Number.isFinite(Number(rawOriginal)) ? frete : Number(rawOriginal);
  const desconto = frete === null || original === null ? 0 : Decimal.max(new Decimal(original).minus(frete), 0).toDecimalPlaces(2).toNumber();
  return { peso: p.toNumber(), devolvido: dev.toNumber(), liquido: liquido.toNumber(), frete, original, desconto };
}

/** Totals of a romaneio line; the freight is null while any of its notes still has a pending calculation. */
export function rancheiroTotals(amounts: RancheiroAmount[]) {
  const sum = (pick: (a: RancheiroAmount) => number) => amounts.reduce((s, a) => s.plus(pick(a)), new Decimal(0)).toDecimalPlaces(2).toNumber();
  const pendente = amounts.some((a) => a.frete === null);
  return { peso: sum((a) => a.peso), devolvido: sum((a) => a.devolvido), liquido: sum((a) => a.liquido), frete: pendente ? null : sum((a) => a.frete ?? 0), desconto: sum((a) => a.desconto) };
}
