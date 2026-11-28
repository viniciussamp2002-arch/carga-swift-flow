export const BILLING_DOC_LABEL: Record<string, string> = { cte: "CT-e", nfse: "Nota fiscal de serviço" };
/** Suggests NFS-e for deliveries inside Teresina/PI and CT-e for intermunicipal or interstate ones. */
export function suggestBillingDocument(cidade: string | null | undefined, uf: string | null | undefined): "cte" | "nfse" {
  const c = (cidade ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  return c === "teresina" && (uf ?? "").trim().toUpperCase() === "PI" ? "nfse" : "cte";
}
