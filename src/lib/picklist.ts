import Decimal from "decimal.js";
import { fiscalItems } from "./returns-rules";

export type PicklistNote = { numero?: string | null; fornecedor?: string | null; itens_xml?: unknown };
export type PicklistLine = { codigo: string; descricao: string; unidade: string; quantidade: number; notas: number };
export type Picklist = { lines: PicklistLine[]; totals: { unidade: string; quantidade: number }[]; semItens: string[] };

/** Consolidated load picklist: sums fiscal items by supplier + product code + unit. Notes without stored items are reported, never guessed. */
export function buildPicklist(notes: PicklistNote[]): Picklist {
  const map = new Map<string, { line: PicklistLine; sum: Decimal }>();
  const semItens: string[] = [];
  for (const n of notes) {
    const items = fiscalItems(n.itens_xml);
    if (!items.length) { semItens.push(String(n.numero ?? "")); continue; }
    const seen = new Set<string>();
    for (const i of items) {
      const unidade = i.unidade.trim().toUpperCase();
      const key = `${(n.fornecedor ?? "").trim().toUpperCase()}|${i.codigo.trim()}|${unidade}`;
      let e = map.get(key);
      if (!e) { e = { line: { codigo: i.codigo.trim(), descricao: i.descricao.trim(), unidade, quantidade: 0, notas: 0 }, sum: new Decimal(0) }; map.set(key, e); }
      e.sum = e.sum.plus(i.quantidade);
      if (!seen.has(key)) { seen.add(key); e.line.notas++; }
    }
  }
  const lines = [...map.values()].map((e) => ({ ...e.line, quantidade: e.sum.toNumber() }))
    .sort((a, b) => a.descricao.localeCompare(b.descricao, "pt-BR", { numeric: true }) || a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }));
  const tot = new Map<string, Decimal>();
  for (const l of lines) tot.set(l.unidade, (tot.get(l.unidade) ?? new Decimal(0)).plus(l.quantidade));
  const totals = [...tot].map(([unidade, q]) => ({ unidade, quantidade: q.toNumber() })).sort((a, b) => a.unidade.localeCompare(b.unidade));
  return { lines, totals, semItens };
}
