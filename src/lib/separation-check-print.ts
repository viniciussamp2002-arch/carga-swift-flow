import { COMPANY } from "./company";
import { fmtNum } from "./format";
import { pickTable, type PrintColumn } from "./print-columns";
import { esc, tableHtml } from "./print-report";
import type { CheckNote, CheckProduct, Discrepancy } from "./separation-check";

export const CHECK_PRINT_COLUMNS: PrintColumn[] = [
  { key: "conferido", label: "Conferido" },
  { key: "nf", label: "Nota fiscal" },
  { key: "cliente", label: "Cliente" },
  { key: "cnpj", label: "CNPJ" },
  { key: "cidade", label: "Cidade / UF" },
  { key: "pedido", label: "Quantidade pedida" },
  { key: "unidade", label: "Unidade" },
  { key: "encontrado", label: "Quantidade encontrada" },
  { key: "observacoes", label: "Observações" },
];

const quantity = (n: number) => fmtNum(n, Number.isInteger(n) ? 0 : 3);

/** Every fiscal request is printed once per product, independently of discrepancy scores or AI suggestions. */
export function separationChecklist(products: CheckProduct[], notes: CheckNote[], selected: string[], alias: (name: string, cnpj?: string | null) => string, discrepancies: Discrepancy[] = []) {
  const byId = new Map(notes.map((n) => [n.id, n]));
  const unique = [...new Map(products.map((p) => [p.key, p])).values()];
  return unique.map((p) => {
    const requests = [...p.pedidos].sort((a, b) => alias(a.cliente, a.cnpj).localeCompare(alias(b.cliente, b.cnpj), "pt-BR", { sensitivity: "base", numeric: true }) || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }));
    const t = pickTable(CHECK_PRINT_COLUMNS.map((c) => c.key), selected, {
      head: CHECK_PRINT_COLUMNS.map((c) => c.label),
      rows: requests.map((a) => {
        const n = byId.get(a.notaId);
        return ["[     ]", a.numero, alias(a.cliente, a.cnpj), a.cnpj ?? "", [n?.cidade, n?.uf].filter(Boolean).join(" / "), quantity(a.quantidade), p.unidade, "________", "________________"];
      }),
      right: [5], widths: [6, 7, 21, 12, 13, 9, 5, 10, 17],
      totals: ["", "", "", "", "", quantity(p.total), "", "", ""],
    });
    const reported = discrepancies.filter((d) => d.key === p.key).map((d) => `${d.tipo === "sobra" ? "Sobrou" : "Faltou"} ${quantity(d.quantidade)} ${p.unidade}`).join("; ");
    return `<h2>${esc(p.codigo)} — ${esc(p.descricao)}</h2><p>Fornecedor: ${esc(notes.find((n) => p.pedidos.some((a) => a.notaId === n.id))?.fornecedor ?? "")} · ${p.pedidos.length} nota(s) · Unidade: ${esc(p.unidade)}</p>${reported ? `<p>Diferença informada: ${esc(reported)}</p>` : ""}${tableHtml(t.head, t.rows, t.right, t.widths, undefined, t.totals)}`;
  }).join("");
}

export function checklistMeta(loadLabel: string, missingItems: string[]) {
  return [
    `${COMPANY.nome} · CNPJ: ${COMPANY.cnpj}`,
    COMPANY.endereco,
    `Carga de entrada: ${loadLabel}`,
    "Conferente: ______________________________  Data: ____/____/________",
    "Confira a quantidade separada para cada cliente/nota. Esta relação mostra os pedidos, não confirma falta nem altera o estoque.",
    ...(missingItems.length ? [`Notas sem produtos guardados, fora da relação: ${missingItems.join(", ")}`] : []),
  ];
}