/** Piracanjuba "Espelho de Frete" (PDF): the freight order lists, per client/CT-e, each NF with its DFF and freight. Reading is pure; applying goes through the normal DFF table and `definir_frete_manual`. */
export type EspelhoEntry = { ordem: string; nf: string; serie: string; dff: string; destino: string; peso: number; frete: number };
export type EspelhoFile = { ordem: string; entries: EspelhoEntry[]; total: number | null };
export type EspelhoNote = { id: string; numero: string; frete: number | null; locked: boolean; dff: string };
export type EspelhoPlan = {
  frete: { id: string; numero: string; de: number; para: number }[];
  dff: { id: string; numero: string; dff: string }[];
  semCalculo: EspelhoEntry[];
  bloqueadas: EspelhoEntry[];
  naoEncontradas: EspelhoEntry[];
};

const brNumber = (v: string) => Number(v.replace(/\./g, "").replace(",", "."));
const cents = (v: number) => Math.round(v * 100);
const digits = (v: string) => v.replace(/\D/g, "").replace(/^0+/, "");

/** Rebuilds the printed lines of a PDF page from its positioned text pieces (top to bottom, left to right). */
export function textLines(items: { str: string; x: number; y: number }[]): string[] {
  const rows: { y: number; parts: { str: string; x: number }[] }[] = [];
  for (const it of items) {
    if (!it.str.trim()) continue;
    const row = rows.find((r) => Math.abs(r.y - it.y) <= 2);
    if (row) row.parts.push(it); else rows.push({ y: it.y, parts: [it] });
  }
  return rows.sort((a, b) => b.y - a.y).map((r) => r.parts.sort((a, b) => a.x - b.x).map((p) => p.str.trim()).join(" "));
}

const ROW = /^\s*\d+\s+(\d+)-(\d+)\s+\d+\s+\d+\s+(\d+)\s+(.+?)\s+-\s+([A-Z]{2})\s+([\d.]+,\d+)\s+([\d.]+,\d{2})\s*$/gm;

/** IT, NF-série, remessa, folha de serviço, DFF, destino, peso, frete. `total` is the order's "Valor dos CT-e", used to prove nothing was skipped. */
export function parseEspelho(text: string): EspelhoFile {
  const ordem = /ORDEM DE FRETE:\s*(\d+)/.exec(text)?.[1] ?? "";
  const entries: EspelhoEntry[] = [];
  for (const m of text.matchAll(ROW)) entries.push({ ordem, nf: m[1]!, serie: m[2]!, dff: m[3]!, destino: `${m[4]!.trim()}/${m[5]!}`, peso: brNumber(m[6]!), frete: brNumber(m[7]!) });
  const total = /Valor dos CT-e:\s*R\$\s*([\d.]+,\d{2})/.exec(text)?.[1];
  return { ordem, entries, total: total ? brNumber(total) : null };
}

/** Null when the file is a complete espelho; otherwise why it cannot be trusted. */
export function espelhoProblem(f: EspelhoFile): string | null {
  if (!f.entries.length) return "não foi reconhecido como espelho de frete";
  if (f.total != null && cents(f.entries.reduce((s, e) => s + e.frete, 0)) !== cents(f.total)) return "a soma das notas lidas não bate com o total do espelho; nada deste arquivo foi aplicado";
  return null;
}

/** Decides what the espelho changes: DFF wherever it differs, freight only where the calculated value differs by a cent or more and is still open. */
export function planEspelho(entries: EspelhoEntry[], notes: EspelhoNote[]): EspelhoPlan {
  const plan: EspelhoPlan = { frete: [], dff: [], semCalculo: [], bloqueadas: [], naoEncontradas: [] };
  const last = new Map(entries.map((e) => [digits(e.nf), e]));
  for (const e of last.values()) {
    const found = notes.filter((n) => digits(n.numero) === digits(e.nf));
    const n = found.length === 1 ? found[0]! : null;
    if (!n) { plan.naoEncontradas.push(e); continue; }
    if (e.dff && n.dff !== e.dff) plan.dff.push({ id: n.id, numero: n.numero, dff: e.dff });
    if (n.frete == null) { plan.semCalculo.push(e); continue; }
    if (cents(n.frete) === cents(e.frete)) continue;
    if (n.locked) plan.bloqueadas.push(e); else plan.frete.push({ id: n.id, numero: n.numero, de: n.frete, para: e.frete });
  }
  return plan;
}
