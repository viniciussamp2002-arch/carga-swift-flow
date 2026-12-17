/** Load planning (preliminary step before the official outbound load): pure grouping, ordering and totals. */
import { clientGroupKey } from "./client-display";
import type { MapGroup } from "./load-layout";

export type PlanNote = {
  id: string; numero: string; cliente?: string | null; cnpj_destinatario?: string | null; fornecedor?: string | null; cnpj_emissor?: string | null;
  cidade?: string | null; uf?: string | null; peso?: number | string | null; volumes?: number | string | null;
  planejamento_id?: string | null; romaneio_id?: string | null; romaneio?: { numero: string } | null;
};
export type PlanClient = { key: string; nome: string; fornecedores: string[]; notas: PlanNote[]; peso: number; volumes: number; romaneios: string[] };
export type PlanCity = { key: string; clientes: PlanClient[]; notas: number; peso: number; volumes: number };

const num = (v: unknown) => Number(v || 0);
const uniq = <T,>(a: T[]) => [...new Set(a)];
/** One city per line: name + UF, case-insensitive. */
export const cityKey = (n: { cidade?: string | null; uf?: string | null }) =>
  `${(n.cidade ?? "").trim().toUpperCase() || "SEM CIDADE"}${n.uf ? `/${n.uf.trim().toUpperCase()}` : ""}`;

export function planTotals(notes: PlanNote[]) {
  return {
    notas: notes.length,
    clientes: uniq(notes.map(clientGroupKey)).length,
    cidades: uniq(notes.map(cityKey)),
    peso: notes.reduce((s, n) => s + num(n.peso), 0),
    volumes: notes.reduce((s, n) => s + num(n.volumes), 0),
  };
}

/** Saved city order first (dropping cities that left the plan), then new cities alphabetically. */
export function orderedCities(notes: PlanNote[], sequencia: string[]): string[] {
  const present = uniq(notes.map(cityKey));
  const saved = uniq(sequencia).filter((c) => present.includes(c));
  return [...saved, ...present.filter((c) => !saved.includes(c)).sort((a, b) => a.localeCompare(b, "pt-BR"))];
}

/** Cities of an official load in the saved map order (`cargas.mapa_layout`); cities of notes not yet on the map come last. */
export function loadCities(notes: PlanNote[] | Pick<PlanNote, "id" | "cidade" | "uf">[], layout: unknown): string[] {
  const byId = new Map(notes.map((n) => [n.id, n]));
  const ids = (Array.isArray(layout) ? layout : []).flatMap((g): unknown[] => (Array.isArray(g?.notas) ? g.notas : []));
  const seq = ids.flatMap((id) => { const n = byId.get(String(id)); return n ? [cityKey(n)] : []; });
  return orderedCities(notes as PlanNote[], seq);
}

export function moveCity(order: string[], from: number, to: number): string[] {
  if (from < 0 || from >= order.length) return order;
  const next = [...order]; const [c] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(next.length, to)), 0, c!);
  return next;
}

/** City → client → notes, with exact subtotals (each note counted once). */
export function planTree(notes: PlanNote[], sequencia: string[], clientName: (n: PlanNote) => string = (n) => n.cliente ?? ""): PlanCity[] {
  return orderedCities(notes, sequencia).map((key) => {
    const inCity = notes.filter((n) => cityKey(n) === key);
    const clientes = uniq(inCity.map(clientGroupKey)).map((ck) => {
      const ns = inCity.filter((n) => clientGroupKey(n) === ck).sort((a, b) => a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }));
      return {
        key: ck, nome: clientName(ns[0]!), fornecedores: uniq(ns.map((n) => (n.fornecedor ?? "").trim()).filter(Boolean)), notas: ns,
        peso: ns.reduce((s, n) => s + num(n.peso), 0), volumes: ns.reduce((s, n) => s + num(n.volumes), 0),
        romaneios: uniq(ns.map((n) => n.romaneio?.numero ?? "").filter(Boolean)),
      };
    }).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    return { key, clientes, notas: inCity.length, peso: inCity.reduce((s, n) => s + num(n.peso), 0), volumes: inCity.reduce((s, n) => s + num(n.volumes), 0) };
  });
}

/** Romaneio ids that would be left split if only `movingIds` left the source plan. */
export function splitRomaneios(sourceNotes: PlanNote[], movingIds: string[]): string[] {
  const moving = new Set(movingIds);
  return uniq(sourceNotes.filter((n) => n.romaneio_id && moving.has(n.id)).map((n) => n.romaneio_id!))
    .filter((r) => sourceNotes.some((n) => n.romaneio_id === r && !moving.has(n.id)));
}

/** Adds every note of the romaneios touched by the selection, so a romaneio always moves whole. */
export function withWholeRomaneios(sourceNotes: PlanNote[], movingIds: string[]): string[] {
  const moving = new Set(movingIds);
  const roms = new Set(sourceNotes.filter((n) => n.romaneio_id && moving.has(n.id)).map((n) => n.romaneio_id!));
  return sourceNotes.filter((n) => moving.has(n.id) || (n.romaneio_id && roms.has(n.romaneio_id))).map((n) => n.id);
}

/** Map lines for the official load: city order kept, one line per client in a city, one single line per romaneio. */
export function planLayout(notes: PlanNote[], sequencia: string[], clientName: (n: PlanNote) => string = (n) => n.cliente ?? ""): MapGroup[] {
  const out: MapGroup[] = []; const done = new Set<string>();
  for (const city of planTree(notes, sequencia, clientName)) for (const c of city.clientes) {
    const loose = c.notas.filter((n) => !n.romaneio_id);
    if (loose.length) out.push({ id: `p:${city.key}:${c.key}`, descricao: `${city.key} — ${c.nome}`, notas: loose.map((n) => n.id), valor_unit: null });
    for (const n of c.notas) {
      if (!n.romaneio_id || done.has(n.romaneio_id)) continue;
      done.add(n.romaneio_id);
      const all = notes.filter((x) => x.romaneio_id === n.romaneio_id);
      const cities = uniq(all.map(cityKey)).length;
      out.push({ id: `r:${n.romaneio_id}`, descricao: `Romaneio ${n.romaneio?.numero ?? ""} — Rancheiro — ${cities} cidade${cities > 1 ? "s" : ""}`, notas: all.map((x) => x.id), valor_unit: null });
    }
  }
  return out;
}

/** Suggests the next planning number: highest numeric active number + 1, three digits. */
export function nextPlanNumber(existing: string[]): string {
  const max = existing.reduce((m, s) => { const v = Number(String(s).replace(/\D/g, "")); return Number.isFinite(v) && v > m ? v : m; }, 0);
  return String(max + 1).padStart(3, "0");
}

/** Only free depot notes can be planned: available, physically received and not in an official load. */
export function canPlanNotes(notes: { status: string; carga_id?: string | null; recebida?: boolean | null }[]) {
  return notes.length > 0 && notes.every((n) => n.status === "disponivel" && !n.carga_id && n.recebida !== false);
}
