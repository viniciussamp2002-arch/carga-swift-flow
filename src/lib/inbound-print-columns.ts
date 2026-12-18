import { fmtBRL, fmtDate, fmtDateTime, fmtNum } from "./format";

type PrintLoad = {
  numero_transporte?: string | null;
  transportadora?: string | null;
  motorista?: string | null;
  placa?: string | null;
  data_carregamento?: string | null;
  previsao_chegada?: string | null;
  data_chegada?: string | null;
};
type PrintNote = {
  numero?: string | null;
  fornecedor?: string | null;
  cliente?: string | null;
  cidade?: string | null;
  uf?: string | null;
  peso?: number | null;
  volumes?: number | null;
  valor?: number | null;
  /** CT-e / NFS-e number already written on the note, when the report asks for it */
  cte?: string | null;
};
type PrintColumn = {
  key: string;
  label: string;
  numeric?: boolean;
  /** relative width; every printed load uses the same proportions */
  weight: number;
  value: (load: PrintLoad, note: PrintNote) => string | number;
};
const date = (value?: string | null) => fmtDate(value ? `${value}T12:00` : null);

export const INBOUND_PRINT_COLUMNS: PrintColumn[] = [
  { key: "transporte", label: "Transporte", weight: 7, value: (c) => c.numero_transporte || "—" },
  { key: "transportadora", label: "Transportadora", weight: 11, value: (c) => c.transportadora || "—" },
  { key: "carregamento", label: "Data do carregamento", weight: 7, value: (c) => date(c.data_carregamento) },
  { key: "motorista", label: "Motorista", weight: 10, value: (c) => c.motorista || "—" },
  { key: "placa", label: "Placa", weight: 6, value: (c) => c.placa || "—" },
  { key: "previsao", label: "Previsão de chegada", weight: 7, value: (c) => date(c.previsao_chegada) },
  { key: "chegada", label: "Chegada", weight: 9, value: (c) => fmtDateTime(c.data_chegada) },
  { key: "nf", label: "NF", weight: 6, value: (_, n) => n.numero || "—" },
  { key: "fornecedor", label: "Fornecedor", weight: 13, value: (_, n) => n.fornecedor || "—" },
  { key: "cliente", label: "Cliente", weight: 16, value: (_, n) => n.cliente || "—" },
  { key: "cidade", label: "Cidade", weight: 10, value: (_, n) => n.cidade || "—" },
  { key: "uf", label: "UF", weight: 3, value: (_, n) => n.uf || "—" },
  { key: "peso", label: "Peso (kg)", weight: 7, numeric: true, value: (_, n) => fmtNum(n.peso, 2) },
  { key: "volumes", label: "Volumes", weight: 5, numeric: true, value: (_, n) => fmtNum(n.volumes) },
  { key: "valor", label: "Valor NF", weight: 8, numeric: true, value: (_, n) => fmtBRL(n.valor) },
  { key: "cte", label: "CT-e", weight: 7, value: (_, n) => n.cte || "—" },
];

export const DEFAULT_INBOUND_PRINT_COLUMNS = ["transporte", "transportadora", "carregamento", "nf", "fornecedor", "cliente", "cidade", "uf", "peso", "volumes", "valor"];

const uniq = (values: (string | null | undefined)[]) => [...new Set(values.map((v) => (v ?? "").trim()).filter(Boolean))].join(" / ");
const total = (values: (number | null | undefined)[]) => Math.round(values.reduce((a: number, v) => a + Number(v ?? 0), 0) * 1000) / 1000;

/** One printed line for a group of notes: NF numbers together, totals summed. Report-only; the fiscal notes are untouched. */
export function mergePrintNotes(notes: PrintNote[]): PrintNote {
  if (notes.length === 1) return notes[0]!;
  return {
    numero: notes.map((n) => n.numero || "—").join(", "),
    fornecedor: uniq(notes.map((n) => n.fornecedor)), cliente: uniq(notes.map((n) => n.cliente)),
    cidade: uniq(notes.map((n) => n.cidade)), uf: uniq(notes.map((n) => n.uf)),
    peso: total(notes.map((n) => n.peso)), volumes: total(notes.map((n) => n.volumes)), valor: total(notes.map((n) => n.valor)),
    cte: [...new Set(notes.map((n) => (n.cte ?? "").trim()).filter(Boolean))].join(", "),
  };
}

/** `groupKey` joins notes sharing a key into one printed line; every load prints by city alphabetically, without changing fiscal records. */
export function inboundPrintData<N extends PrintNote>(selected: string[], load: PrintLoad, notes: N[], groupKey?: (n: N) => string) {
  const columns = INBOUND_PRINT_COLUMNS.filter((c) => selected.includes(c.key));
  const groups = new Map<string, N[]>();
  notes.forEach((n, i) => { const k = groupKey ? groupKey(n) : `i:${i}`; groups.set(k, [...(groups.get(k) ?? []), n]); });
  const lines = [...groups.values()].map(mergePrintNotes).sort((a, b) => {
    const cityA = (a.cidade ?? "").trim();
    const cityB = (b.cidade ?? "").trim();
    if (!cityA || !cityB) return Number(!cityA) - Number(!cityB);
    return cityA.localeCompare(cityB, "pt-BR", { sensitivity: "base" });
  });
  const nf = columns.findIndex((c) => c.key === "nf");
  return {
    headers: columns.map((c) => c.label),
    rows: lines.map((n) => columns.map((c) => c.value(load, n))),
    right: columns.flatMap((c, i) => c.numeric ? [i] : []),
    widths: columnWidths(columns.map((c) => c.weight)),
    /** index of the NF column, whose numbers shrink to stay on one line */
    fit: nf >= 0 ? nf : undefined,
  };
}
/** Percent widths from relative weights; identical input always yields identical widths. */
export function columnWidths(weights: number[]) {
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  return weights.map((w) => (w / total) * 100);
}
