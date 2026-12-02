import { describe, expect, it } from "vitest";
import { supplierLabelFromNotes, supplierNameResolver } from "./supplier-display";

const suppliers = [
  { id: "a", cnpj: "12345678000190", nome: "Fornecedor Empresarial LTDA", nome_fantasia: "Nome Fantasia" },
  { id: "b", cnpj: "98765432000110", nome: "Razão Social Sem Fantasia", nome_fantasia: "  " },
];
const name = supplierNameResolver(suppliers);
describe("supplier display names", () => {
  it("prefers the registered trade name by issuer CNPJ", () => {
    expect(name("Nome original do XML", "12.345.678/0001-90")).toBe("Nome Fantasia");
  });
  it("falls back to the registered legal name when the trade name is blank", () => {
    expect(name("Nome antigo", "98765432000110")).toBe("Razão Social Sem Fantasia");
  });
  it("resolves supplier IDs for financial displays", () => {
    expect(name("Nome antigo da cobrança", null, "a")).toBe("Nome Fantasia");
  });
  it("resolves legacy name-only records without changing their identity", () => {
    expect(name(" fornecedor empresarial ltda ")).toBe("Nome Fantasia");
    expect(suppliers[0]?.nome).toBe("Fornecedor Empresarial LTDA");
  });
  it("keeps unknown suppliers unchanged", () => {
    expect(name("Fornecedor não cadastrado", "00000000000000")).toBe("Fornecedor não cadastrado");
  });
  it("uses fiscal issuers to distinguish branches with the same legal name", () => {
    const resolve = supplierNameResolver([
      { cnpj: "02089969000530", nome: "Laticinios Bela Vista S.A.", nome_fantasia: "PIRACANJUBA" },
      { cnpj: "02089969001340", nome: "Laticinios Bela Vista S.A.", nome_fantasia: null },
    ]);
    expect(supplierLabelFromNotes("Laticinios Bela Vista S.A.", [
      { fornecedor: "Laticinios Bela Vista S.A.", cnpj_emissor: "02089969000530" },
    ], resolve)).toBe("PIRACANJUBA");
    expect(resolve("Laticinios Bela Vista S.A.", "02089969001340")).toBe("Laticinios Bela Vista S.A.");
  });
  it("does not confuse suppliers sharing a trade name", () => {
    const resolve = supplierNameResolver([...suppliers, { id: "c", cnpj: "11111111000111", nome: "Outra Razão Social", nome_fantasia: "Nome Fantasia" }]);
    expect(resolve("Nome Fantasia")).toBe("Nome Fantasia");
    expect(resolve("Nome Fantasia", "11111111000111")).toBe("Nome Fantasia");
    expect(resolve("Outra Razão Social", null, "c")).toBe("Nome Fantasia");
  });
});