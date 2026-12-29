import { fiscalItems } from "./returns-rules";
import { normalizeProductSearch } from "./occurrence-product-search";
import type { CheckNote } from "./separation-check";
import type { NFeItem } from "./xml-parser";

export type ProductNote = CheckNote & { chave_nfe?: string | null };
export type ProductDetails = NFeItem & { preco: number | null; total: number | null; ncm: string; cfop: string; ean: string };

export function loadProductResults(notes: ProductNote[], query: string) {
  const terms = normalizeProductSearch(query.trim()).split(/\s+/).filter(Boolean);
  return notes.flatMap(note => fiscalItems(note.itens_xml).filter(item => {
    const text = normalizeProductSearch(`${item.codigo} ${item.descricao}`);
    return terms.every(term => text.includes(term));
  }).map(item => ({ note, item })));
}

/** Only the original fiscal line can provide its price; never infer it from the note total. */
export function matchingProductDetails(items: ProductDetails[], item: NFeItem) {
  const matches = items.filter(candidate => candidate.numero === item.numero && candidate.codigo === item.codigo);
  return matches.length === 1 ? matches[0] : undefined;
}

export function readProductDetails(xml: string, expectedKey: string): ProductDetails[] {
  const dom = new DOMParser().parseFromString(xml.replace(/(<\/?)[\w.-]+:([\w.-]+)/g, "$1$2"), "text/xml");
  const inf = dom.getElementsByTagName("infNFe")[0];
  if (dom.getElementsByTagName("parsererror").length || !inf || (inf.getAttribute("Id") ?? "").replace(/^NFe/, "") !== expectedKey) throw new Error("O XML não corresponde a esta nota fiscal.");
  const text = (prod: Element, tag: string) => prod.getElementsByTagName(tag)[0]?.textContent?.trim() ?? "";
  const money = (value: string) => value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
  return Array.from(inf.getElementsByTagName("det")).flatMap(det => {
    const prod = det.getElementsByTagName("prod")[0];
    if (!prod) return [];
    return [{ numero: det.getAttribute("nItem") ?? "", codigo: text(prod, "cProd"), descricao: text(prod, "xProd"), unidade: text(prod, "uCom"), quantidade: Number(text(prod, "qCom")), preco: money(text(prod, "vUnCom")), total: money(text(prod, "vProd")), ncm: text(prod, "NCM"), cfop: text(prod, "CFOP"), ean: text(prod, "cEAN") }];
  });
}