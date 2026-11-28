/** Suppliers of an inbound load: the load's own supplier plus each note's issuer, so a mixed load appears on every related card. */
export function inboundSuppliers(c: { fornecedor?: string | null; notas_fiscais?: { fornecedor?: string | null }[] | null }): string[] {
  const set = new Set<string>();
  const add = (v?: string | null) => { const t = (v ?? "").trim(); if (t) set.add(t); };
  add(c.fornecedor);
  for (const n of c.notas_fiscais ?? []) add(n.fornecedor);
  return [...set];
}

export type SupplierCard = { fornecedor: string; transito: number; recebidas: number; total: number };
const IN_TRANSIT = new Set(["prevista", "em_transito"]);
const RECEIVED = new Set(["recebida", "recebida_parcial"]);

/** One card per supplier; each load counts once per card. Suppliers with loads in transit come first. */
export function supplierCards(loads: { status: string; fornecedor?: string | null; notas_fiscais?: { fornecedor?: string | null }[] | null }[]): SupplierCard[] {
  const m = new Map<string, SupplierCard>();
  for (const c of loads) for (const f of inboundSuppliers(c)) {
    const k = m.get(f) ?? { fornecedor: f, transito: 0, recebidas: 0, total: 0 };
    k.total++; if (IN_TRANSIT.has(c.status)) k.transito++; if (RECEIVED.has(c.status)) k.recebidas++;
    m.set(f, k);
  }
  return [...m.values()].sort((a, b) => (b.transito > 0 ? 1 : 0) - (a.transito > 0 ? 1 : 0) || b.transito - a.transito || a.fornecedor.localeCompare(b.fornecedor, "pt-BR"));
}
