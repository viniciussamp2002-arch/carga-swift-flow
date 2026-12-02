import { expect, it } from "vitest";
import { supplierNameResolver } from "./supplier-display";
import { receivingDisplaySnapshot, occurrenceDisplaySnapshot } from "./supplier-snapshots";
import { initialReceivingData } from "./receiving-rules";
import type { OccurrenceSnapshot } from "./receiving-reports";

const name = supplierNameResolver([{ cnpj: "12345678000190", nome: "Fornecedor Empresarial LTDA", nome_fantasia: "Nome Fantasia" }]);

it("changes receipt presentation without mutating fiscal or payment snapshots", () => {
  const data = initialReceivingData({ id: "carga1", numero_transporte: "582", transportadora: "Origem" }, [{ id: "nf1", numero: "1", fornecedor: "Fornecedor Empresarial LTDA", peso: 8500, volumes: 100 }], "Conferente");
  data.valor_total = 297.5;
  const printable = receivingDisplaySnapshot(data, name);
  expect(printable.fornecedores).toEqual(["Nome Fantasia"]);
  expect(printable.notas[0]?.fornecedor).toBe("Nome Fantasia");
  expect(data.notas[0]?.fornecedor).toBe("Fornecedor Empresarial LTDA");
  expect(data.fornecedores).toEqual(["Fornecedor Empresarial LTDA"]);
  expect(printable.valor_total).toBe(297.5);
  expect(printable.peso_kg).toBe(8500);
  expect(printable.pagamento).toEqual(data.pagamento);
});

it("changes occurrence report presentation without altering the saved event", () => {
  const data: OccurrenceSnapshot = { transporte: "582", transportadora: "Origem", motorista: "Motorista", placa: "ABC1D23", cpf: "", data: "2026-12-02", conferente: "Conferente", ocorrencia_ids: ["o1"], ocorrencias: [{ id: "o1", numero_nf: "1", fornecedor: "Fornecedor Empresarial LTDA", produto_codigo: "PROD", produto_descricao: "Produto", quantidade: 2, unidade: "CX", tipo: "avaria", descricao: "Duas caixas" }] };
  const printable = occurrenceDisplaySnapshot(data, name);
  expect(printable.ocorrencias[0]?.fornecedor).toBe("Nome Fantasia");
  expect(data.ocorrencias[0]?.fornecedor).toBe("Fornecedor Empresarial LTDA");
  expect(printable.ocorrencias[0]?.quantidade).toBe(2);
  expect(printable.ocorrencia_ids).toEqual(["o1"]);
});