import { describe, expect, it } from "vitest";
import { matchesSupplierFinanceStatus } from "./supplier-finance-filter";
import type { SupplierFinanceCard } from "./billing";

const empty: SupplierFinanceCard = { key: "a", nome: "Fornecedor", pendNotas: 0, pendValor: 0, pendCalculo: 0, envNotas: 0, envSaldo: 0, pagNotas: 0, pagValor: 0 };
describe("filtros da visão de fornecedores", () => {
  it("pendente de envio inclui nota sem cálculo e não inclui só cobrança enviada", () => {
    expect(matchesSupplierFinanceStatus({ ...empty, pendNotas: 1, pendCalculo: 1 }, "pendente")).toBe(true);
    expect(matchesSupplierFinanceStatus({ ...empty, envNotas: 1 }, "pendente")).toBe(false);
  });
  it("aguardando pagamento inclui saldo parcial e exclui fornecedor somente pago", () => {
    expect(matchesSupplierFinanceStatus({ ...empty, envSaldo: 15 }, "enviada")).toBe(true);
    expect(matchesSupplierFinanceStatus({ ...empty, pagValor: 100 }, "enviada")).toBe(false);
  });
  it("qualquer pendência inclui envio ou saldo aberto, não pagamentos concluídos", () => {
    expect(matchesSupplierFinanceStatus({ ...empty, pendNotas: 1 }, "aberta")).toBe(true);
    expect(matchesSupplierFinanceStatus({ ...empty, envSaldo: 20 }, "aberta")).toBe(true);
    expect(matchesSupplierFinanceStatus({ ...empty, pagNotas: 1 }, "aberta")).toBe(false);
  });
  it("cálculo pendente usa a quantidade sem cálculo, não o valor zero", () => {
    expect(matchesSupplierFinanceStatus({ ...empty, pendCalculo: 1 }, "calculo")).toBe(true);
    expect(matchesSupplierFinanceStatus({ ...empty, pendNotas: 1 }, "calculo")).toBe(false);
  });
  it("pagamentos no mês inclui parcial recebido sem nota totalmente paga", () => {
    expect(matchesSupplierFinanceStatus({ ...empty, pagValor: 25 }, "paga")).toBe(true);
    expect(matchesSupplierFinanceStatus(empty, "paga")).toBe(false);
    expect(matchesSupplierFinanceStatus(empty, "all")).toBe(true);
  });
});