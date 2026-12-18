import type { SupplierFinanceCard } from "./billing";

export function matchesSupplierFinanceStatus(c: SupplierFinanceCard, status: string): boolean {
  switch (status) {
    case "pendente": return c.pendNotas > 0;
    case "enviada": return c.envNotas > 0 || c.envSaldo > 0;
    case "aberta": return c.pendNotas > 0 || c.envNotas > 0 || c.envSaldo > 0;
    case "calculo": return c.pendCalculo > 0;
    case "paga": return c.pagNotas > 0 || c.pagValor > 0;
    default: return true;
  }
}