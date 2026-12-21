/** Route of an outbound load on the map: pure ordering, delivery state per city and coordinate lookup. Read-only over the load's notes. */
import { cityKey, loadCities } from "./planning";

export type RouteNote = { id: string; numero: string; cliente?: string | null; cnpj_destinatario?: string | null; cidade?: string | null; uf?: string | null; status?: string | null };
export type RouteReturn = { tipo?: string | null; nota: RouteNote | null };
export type NoteOutcome = "entregue" | "pendente" | "retorno" | "recusa";
export type StopState = "entregue" | "parcial" | "pendente" | "voltou";
export type RouteStopNote = { id: string; numero: string; cliente: string; cnpj: string; outcome: NoteOutcome };
export type RouteStop = { key: string; cidade: string; uf: string; seq: number; notes: RouteStopNote[]; total: number; delivered: number; returned: number; state: StopState; next: boolean };
/** Coordinates by state and normalized city name, as served in /geo/municipios.json (IBGE municipalities). */
export type GeoIndex = Record<string, Record<string, [number, number]>>;

/** Every load leaves from the depot in Teresina/PI. */
export const ROUTE_ORIGIN = { cidade: "TERESINA", uf: "PI" } as const;

export const STOP_STATE_LABEL: Record<StopState, string> = { entregue: "Entregue", parcial: "Em andamento", pendente: "A entregar", voltou: "Voltou sem entrega" };
export const NOTE_OUTCOME_LABEL: Record<NoteOutcome, string> = { entregue: "Entregue", pendente: "A entregar", retorno: "Retorno", recusa: "Recusada" };

/** City name as indexed in the coordinates file: no accents, apostrophes or hyphens, single spaces, upper case. */
export function geoKey(cidade: string | null | undefined): string {
  return (cidade ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
}

export function findCoords(index: GeoIndex | null | undefined, cidade: string | null | undefined, uf: string | null | undefined): [number, number] | null {
  const state = index?.[(uf ?? "").trim().toUpperCase()];
  return state?.[geoKey(cidade)] ?? null;
}

/**
 * One stop per city, reversing the load's saved loading map (`cargas.mapa_layout`): last loaded, first delivered.
 * Only office-confirmed deliveries (`entregue`) turn a note green; notes that came back (`carga_retornos`) stay in their
 * city without counting as a delivery. `onRoad` marks the first city that still has something to deliver as the next stop.
 */
export function routeStops(notes: RouteNote[], returns: RouteReturn[], layout: unknown, onRoad: boolean): RouteStop[] {
  const back = returns.flatMap((r) => (r.nota ? [{ nota: r.nota, outcome: (r.tipo === "recusa" ? "recusa" : "retorno") as NoteOutcome }] : []));
  const linked = new Set(notes.map((n) => n.id));
  const rows = [
    ...notes.map((n) => ({ nota: n, outcome: (n.status === "entregue" ? "entregue" : "pendente") as NoteOutcome })),
    ...back.filter((r) => !linked.has(r.nota.id)),
  ];
  const order = loadCities(rows.map((r) => r.nota), layout).reverse();
  let nextTaken = false;
  return order.map((key, i) => {
    const mine = rows.filter((r) => cityKey(r.nota) === key);
    const first = mine[0]?.nota;
    const delivered = mine.filter((r) => r.outcome === "entregue").length;
    const returned = mine.filter((r) => r.outcome === "retorno" || r.outcome === "recusa").length;
    const pending = mine.length - delivered - returned;
    const state: StopState = pending === 0 ? (delivered > 0 ? "entregue" : "voltou") : delivered + returned > 0 ? "parcial" : "pendente";
    const next = onRoad && !nextTaken && pending > 0;
    if (next) nextTaken = true;
    return {
      key, seq: i + 1, state, next, total: mine.length, delivered, returned,
      cidade: (first?.cidade ?? "").trim().toUpperCase() || "SEM CIDADE", uf: (first?.uf ?? "").trim().toUpperCase(),
      notes: mine.map((r) => ({ id: r.nota.id, numero: r.nota.numero, cliente: r.nota.cliente ?? "", cnpj: r.nota.cnpj_destinatario ?? "", outcome: r.outcome })),
    };
  });
}

/** Cities already closed (delivered or came back) out of the total, for the header line. */
export function routeSummary(stops: RouteStop[]) {
  const done = stops.filter((s) => s.state === "entregue" || s.state === "voltou").length;
  return { total: stops.length, done, next: stops.find((s) => s.next) ?? null };
}
