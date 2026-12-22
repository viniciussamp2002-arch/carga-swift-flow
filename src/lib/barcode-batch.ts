import { isNfeAccessKey, normalizeAccessKey } from "./meudanfe";

export type ScanOutcome = "added" | "duplicate" | "repeat" | "invalid";
export type LastScan = { key: string; at: number } | null;

/** How long the same barcode may stay in front of the camera without being reported again. */
export const SCAN_QUIET_MS = 2500;

/**
 * Accumulates one continuous camera reading. Only a complete, valid NF-e key enters the list;
 * a key already in the list is never added twice, and the paper still under the camera
 * ("repeat") is ignored silently instead of warning on every frame.
 */
export function scanRead(keys: readonly string[], raw: string, last: LastScan, now: number): { keys: string[]; outcome: ScanOutcome; key: string } {
  const key = normalizeAccessKey(raw);
  if (!isNfeAccessKey(key)) return { keys: [...keys], outcome: "invalid", key: "" };
  if (last && last.key === key && now - last.at < SCAN_QUIET_MS) return { keys: [...keys], outcome: "repeat", key };
  if (keys.includes(key)) return { keys: [...keys], outcome: "duplicate", key };
  return { keys: [...keys, key], outcome: "added", key };
}

/** NF number printed on the DANFE, taken from the access key (positions 26–34). */
export function keyNoteNumber(key: string) {
  return String(Number(normalizeAccessKey(key).slice(25, 34)));
}

/** Adds scanned keys to the ones already listed, keeping the first occurrence of each. */
export function mergeKeys(current: readonly string[], scanned: readonly string[]) {
  return [...new Set([...current, ...scanned])];
}
