import Decimal from "decimal.js";
import { suggestBillingDocument } from "./billing-doc";

/** Semalo-67 and Semalo-48 are branches of the same company, so the CNPJ root gives both the same screen. */
export const isSemaloSupplier = (cnpj: string | null | undefined) => (cnpj ?? "").replace(/\D/g, "").slice(0, 8) === "36804268";

export type SemaloNote = { nf: string; cliente: string; cidade: string; uf: string; entrega: string; peso: number; valorNf: number; frete: number };
export type SemaloSection<T> = { key: "teresina" | "outras"; label: string; rows: T[] };

/** Teresina is billed by service invoice and the other cities by CT-e, so they are always listed and counted apart. */
export function semaloSections<T>(rows: T[], place: (r: T) => { cidade?: string | null; uf?: string | null }): SemaloSection<T>[] {
  const teresina = (r: T) => { const p = place(r); return suggestBillingDocument(p.cidade, p.uf) === "nfse"; };
  const all: SemaloSection<T>[] = [
    { key: "teresina", label: "Teresina · nota fiscal de serviço", rows: rows.filter(teresina) },
    { key: "outras", label: "Demais cidades · CT-e", rows: rows.filter((r) => !teresina(r)) },
  ];
  return all.filter((s) => s.rows.length > 0);
}

const sum = (rows: SemaloNote[], pick: (r: SemaloNote) => number) => rows.reduce((t, r) => t.plus(pick(r) || 0), new Decimal(0)).toDecimalPlaces(2).toNumber();
export const SEMALO_HEADERS = ["Nota fiscal", "Cliente", "Cidade", "Entrega", "Peso", "Valor da nota", "Valor do frete"];

/** Spreadsheet cells of the selected notes: one block per section with its subtotal, then the grand total. */
export function semaloSheet(notes: SemaloNote[]): (string | number)[][] {
  const out: (string | number)[][] = [];
  const total = (label: string, rows: SemaloNote[]) => [label, `${rows.length} nota(s)`, "", "", sum(rows, (r) => r.peso), sum(rows, (r) => r.valorNf), sum(rows, (r) => r.frete)];
  for (const s of semaloSections(notes, (n) => n)) {
    out.push([s.key === "teresina" ? "TERESINA" : "DEMAIS CIDADES"], SEMALO_HEADERS);
    for (const n of s.rows) out.push([n.nf, n.cliente, `${n.cidade}/${n.uf}`, n.entrega, n.peso, n.valorNf, n.frete]);
    out.push(total(s.key === "teresina" ? "TOTAL TERESINA" : "TOTAL DEMAIS CIDADES", s.rows), []);
  }
  out.push(total("TOTAL GERAL", notes));
  return out;
}
