export interface SupplierIdentity {
  id?: string;
  cnpj: string;
  nome: string;
  nome_fantasia?: string | null;
}

export type SupplierName = (original: string | null | undefined, cnpj?: string | null, id?: string | null) => string;

export interface SupplierReference { fornecedor?: string | null; cnpj_emissor?: string | null }

/** A name-only load label can be disambiguated using the unchanged fiscal issuers of its notes. */
export function supplierLabelFromNotes(original: string | null | undefined, notes: readonly SupplierReference[], name: SupplierName): string {
  const matches = notes.filter(n => normalize(n.fornecedor ?? "") === normalize(original ?? ""));
  const labels = [...new Set(matches.map(n => name(n.fornecedor, n.cnpj_emissor)).filter(Boolean))];
  return labels.length ? labels.join(" / ") : name(original);
}

const digits = (value: string) => value.replace(/\D/g, "");
const normalize = (value: string) => value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").toUpperCase();

/** Presentation only. Never use the returned label as a fiscal identity or a persisted supplier key. */
export function supplierNameResolver(suppliers: readonly SupplierIdentity[]): SupplierName {
  const byId = new Map(suppliers.filter(s => s.id).map(s => [s.id, s]));
  const byCnpj = new Map(suppliers.filter(s => digits(s.cnpj)).map(s => [digits(s.cnpj), s]));
  const byName = new Map<string, SupplierIdentity[]>();
  for (const supplier of suppliers) {
    for (const name of new Set([normalize(supplier.nome), normalize(supplier.nome_fantasia ?? "")])) {
      if (name) byName.set(name, [...(byName.get(name) ?? []), supplier]);
    }
  }
  return (original, cnpj, id) => {
    const candidates = byName.get(normalize(original ?? "")) ?? [];
    const supplier = (id ? byId.get(id) : undefined) ?? (cnpj && digits(cnpj) ? byCnpj.get(digits(cnpj)) : undefined)
      ?? (candidates.length === 1 ? candidates[0] : undefined);
    if (supplier) return supplier.nome_fantasia?.trim() || supplier.nome;
    const labels = new Set(candidates.map(s => s.nome_fantasia?.trim() || s.nome));
    return labels.size === 1 ? [...labels][0] ?? original ?? "" : original ?? "";
  };
}