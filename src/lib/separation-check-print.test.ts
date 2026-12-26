import { describe, expect, it } from "vitest";
import { CHECK_PRINT_COLUMNS, checklistMeta, separationChecklist } from "./separation-check-print";
import { separationProducts, type CheckNote } from "./separation-check";

const notes: CheckNote[] = Array.from({ length: 5 }, (_, i) => ({
  id: `n${i}`, numero: `${100 + i}`, cliente: `Cliente ${i}`, cnpj_destinatario: `cnpj${i}`, cidade: "Teresina", uf: "PI", fornecedor: "Fornecedor",
  itens_xml: [{ numero: "1", codigo: "123", descricao: "Produto <teste>", unidade: "CX", quantidade: 10 + i }],
}));
const keys = CHECK_PRINT_COLUMNS.map((c) => c.key);
const alias = (name: string) => `${name} apelido`;

describe("checklist por produto", () => {
  it("imprime todos os cinco clientes e quantidades sem exigir sobra/falta ou IA", () => {
    const { produtos } = separationProducts(notes);
    const html = separationChecklist(produtos, notes, keys, alias);
    for (let i = 0; i < 5; i++) {
      expect(html).toContain(`Cliente ${i} apelido`);
      expect(html).toContain(`<td>${100 + i}</td>`);
      expect(html).toContain(`<td class="r">${10 + i}</td>`);
    }
    expect(html).toContain("Teresina / PI");
    expect(html).toContain("Produto &lt;teste&gt;");
    expect(html).toContain("Quantidade encontrada");
    expect(html).toContain("[     ]");
    expect(html).toContain("<b>60</b>");
  });

  it("não duplica o produto com sobra e falta e mantém as quantidades fiscais", () => {
    const { produtos } = separationProducts(notes);
    const product = produtos[0]!;
    const html = separationChecklist([product, product], notes, keys, alias, [{ key: product.key, tipo: "sobra", quantidade: 25 }, { key: product.key, tipo: "falta", quantidade: 3 }]);
    expect(html.match(/<h2>/g)).toHaveLength(1);
    expect(html).toContain("Sobrou 25 CX; Faltou 3 CX");
    expect(html).toContain("<b>60</b>");
    expect(notes[0]?.itens_xml).toEqual([{ numero: "1", codigo: "123", descricao: "Produto <teste>", unidade: "CX", quantidade: 10 }]);
  });

  it("respeita a escolha de colunas e avisa notas sem produtos", () => {
    const html = separationChecklist(separationProducts(notes).produtos, notes, ["nf", "cliente"], alias);
    expect(html).not.toContain("Quantidade encontrada");
    expect(html).not.toContain("Teresina / PI");
    expect(html).not.toContain("<b>60</b>");
    expect(checklistMeta("TR-100", ["999"]).join(" ")).toContain("Notas sem produtos guardados, fora da relação: 999");
    expect(checklistMeta("TR-100", []).join(" ")).toContain("Carga de entrada: TR-100");
  });
});