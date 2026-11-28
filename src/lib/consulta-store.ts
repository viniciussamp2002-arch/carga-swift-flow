import { useSyncExternalStore } from "react";

/** One global consultation panel (NF or outbound load) so every screen opens the same view without leaving the page. */
export type Consulta = { kind: "nota"; id: string } | { kind: "carga"; id: string } | null;
let current: Consulta = null;
const listeners = new Set<() => void>();
export function openConsulta(c: Consulta) { current = c; listeners.forEach((l) => l()); }
export function useConsulta() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => current, () => null);
}
