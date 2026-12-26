import type { ReceivingNote } from "./receiving-rules";
import type { NFeItem } from "./xml-parser";

export type OccurrenceProductResult = { note: ReceivingNote; item: NFeItem };

export function normalizeProductSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function searchOccurrenceProducts(notes: ReceivingNote[], query: string): OccurrenceProductResult[] {
  const term = normalizeProductSearch(query.trim());
  if (!term) return [];
  const results: OccurrenceProductResult[] = [];
  for (const note of notes) {
    const items = Array.isArray(note.itens_xml) ? note.itens_xml as NFeItem[] : [];
    for (const item of items) {
      const code = normalizeProductSearch(String(item.codigo ?? ""));
      const description = normalizeProductSearch(String(item.descricao ?? ""));
      if (code.includes(term) || description.includes(term)) results.push({ note, item });
    }
  }
  return results;
}
