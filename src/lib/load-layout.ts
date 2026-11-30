import { clientGroupKey } from "./client-display";
import type { MapRow } from "./load-map";

/** One line of the loading map. Order of the array is the loading sequence. Notes stay individual records. */
export type MapGroup = { id: string; descricao: string; notas: string[]; valor_unit?: number | null };
export type MapMode = "individual" | "cliente" | "personalizado";
export type LayoutNote = { id: string; numero: string; cliente?: string | null; cnpj_destinatario?: string | null; cidade?: string | null; uf?: string | null; fornecedor?: string | null; peso?: number | string | null; volumes?: number | string | null };

const city = (n: LayoutNote) => `${(n.cidade ?? "").trim() || "Sem cidade"}${n.uf ? `/${n.uf}` : ""}`;
type Namer = (n: LayoutNote) => string;
/** Map line label: city first, then client. */
const label = (n: LayoutNote, clientName: Namer) => `${city(n)} — ${clientName(n)}`;
/** Label written by earlier versions (client first); only used to upgrade untouched saved descriptions. */
const legacyLabel = (n: LayoutNote, clientName: Namer) => `${clientName(n)} — ${city(n)}`;

/** Builds a layout that contains each current note exactly once, keeping the saved order and dropping notes no longer in the load. */
export function buildLayout(mode: MapMode, notes: LayoutNote[], saved: MapGroup[], clientName: (n: LayoutNote) => string = (n) => n.cliente ?? ""): MapGroup[] {
  const byId = new Map(notes.map((n) => [n.id, n]));
  const savedOrder = saved.flatMap((g) => g.notas).filter((id) => byId.has(id));
  const seen = new Set<string>();
  const ordered = [...savedOrder, ...notes.map((n) => n.id)].filter((id) => (seen.has(id) ? false : (seen.add(id), true)));
  const unit = new Map<string, number | null | undefined>();
  for (const g of saved) for (const id of g.notas) unit.set(id, g.valor_unit);
  if (mode === "individual") return ordered.map((id) => { const n = byId.get(id)!; return { id: `n:${id}`, descricao: label(n, clientName), notas: [id], valor_unit: unit.get(id) ?? null }; });
  if (mode === "cliente") {
    const groups = new Map<string, MapGroup>();
    for (const id of ordered) {
      const n = byId.get(id)!; const k = clientGroupKey(n);
      const g = groups.get(k) ?? { id: `c:${k}`, descricao: label(n, clientName), notas: [], valor_unit: unit.get(id) ?? null };
      g.notas.push(id); groups.set(k, g);
    }
    return [...groups.values()];
  }
  const used = new Set<string>();
  const out: MapGroup[] = [];
  for (const g of saved) {
    const ids = g.notas.filter((id) => byId.has(id) && !used.has(id));
    ids.forEach((id) => used.add(id));
    if (!ids.length) continue;
    const first = byId.get(ids[0]!)!;
    out.push({ ...g, descricao: g.descricao === legacyLabel(first, clientName) ? label(first, clientName) : g.descricao, notas: ids });
  }
  for (const id of ordered) if (!used.has(id)) { const n = byId.get(id)!; out.push({ id: `n:${id}`, descricao: label(n, clientName), notas: [id], valor_unit: null }); }
  return out;
}

/** Merges the selected lines into one custom line (placed where the first selected line was). */
export function mergeGroups(layout: MapGroup[], ids: string[], descricao: string): MapGroup[] {
  const pick = layout.filter((g) => ids.includes(g.id));
  if (pick.length < 2) return layout;
  const merged: MapGroup = { id: `g:${pick.map((g) => g.id).join("+")}`, descricao: descricao.trim() || pick[0]!.descricao, notas: pick.flatMap((g) => g.notas), valor_unit: pick[0]!.valor_unit ?? null };
  const at = layout.findIndex((g) => ids.includes(g.id));
  const rest = layout.filter((g) => !ids.includes(g.id));
  rest.splice(Math.min(at, rest.length), 0, merged);
  return rest;
}

/** Splits a line back into one line per note. */
export function splitGroup(layout: MapGroup[], id: string, notes: LayoutNote[], clientName: (n: LayoutNote) => string = (n) => n.cliente ?? ""): MapGroup[] {
  const i = layout.findIndex((g) => g.id === id);
  if (i < 0) return layout;
  const byId = new Map(notes.map((n) => [n.id, n]));
  const parts = layout[i]!.notas.filter((x) => byId.has(x)).map((nid) => { const n = byId.get(nid)!; return { id: `n:${nid}`, descricao: label(n, clientName), notas: [nid], valor_unit: layout[i]!.valor_unit ?? null }; });
  return [...layout.slice(0, i), ...parts, ...layout.slice(i + 1)];
}

export function moveGroup(layout: MapGroup[], from: number, to: number): MapGroup[] {
  if (from < 0 || from >= layout.length) return layout;
  const t = Math.max(0, Math.min(layout.length - 1, to));
  const next = [...layout]; const [g] = next.splice(from, 1); next.splice(t, 0, g!); return next;
}

const num = (v: unknown) => Number(v || 0);

/** Map lines with exact totals: each note's weight and volumes counted once. Notes in `flagged` (open occurrence) get a `*` after the number. */
export function layoutRows(layout: MapGroup[], notes: LayoutNote[], flagged: Set<string> = new Set()): MapRow[] {
  const byId = new Map(notes.map((n) => [n.id, n]));
  return layout.map((g) => {
    const list = g.notas.map((id) => byId.get(id)).filter((n): n is LayoutNote => !!n);
    const sup = [...new Set(list.map((n) => (n.fornecedor ?? "").trim()).filter(Boolean))];
    return {
      destino: `${g.descricao} — ${list.length} NF${list.length > 1 ? "s" : ""} (${list.map((n) => `${n.numero}${flagged.has(n.id) ? "*" : ""}`).join(", ")})`,
      fornecedor: sup.length === 1 ? sup[0]! : sup.length ? "Diversos" : "—",
      peso: list.reduce((s, n) => s + num(n.peso), 0),
      volumes: list.reduce((s, n) => s + num(n.volumes), 0),
      valor_unit: g.valor_unit ?? null,
    };
  });
}

/** Unloading total: volumes × unit value per line, rounded to cents; lines without a value count zero. */
export function unloadingTotal(rows: { volumes: number; valor_unit?: number | null }[]) {
  return Math.round(rows.reduce((s, r) => s + (r.valor_unit != null ? r.volumes * r.valor_unit : 0), 0) * 100) / 100;
}

export function kmRodado(ini: number | null | undefined, fim: number | null | undefined): number | null {
  if (ini == null || fim == null || !Number.isFinite(ini) || !Number.isFinite(fim) || fim < ini) return null;
  return fim - ini;
}
