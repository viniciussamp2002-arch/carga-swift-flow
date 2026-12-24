export function schedulingClientName(original: string, cnpj: string | null, clients: { cnpj: string; apelido: string }[]) {
  const digits = (s: string) => s.replace(/\D/g, "");
  return clients.find(c => digits(c.cnpj) === digits(cnpj ?? ""))?.apelido.trim() || original;
}
/** Keeps the supplier's leading client code while replacing only the display name. */
export function pedidoClientName(original: string | null | undefined, nickname: string) {
  const name = (original ?? "").trim();
  if (!nickname.trim() || nickname === original) return name || "—";
  const code = name.match(/^(\d+)\s*(?:[-–—]\s*|\s+)/)?.[1];
  return code ? `${code} - ${nickname.trim()}` : nickname.trim();
}
/** Client identification colours; each theme chooses the surface tint. The stored "laranja" key is kept for existing records. */
export const CLIENT_ROW_COLORS = [{ key: "cinza", label: "Cinza" }, { key: "laranja", label: "Amarelo" }, { key: "azul", label: "Azul" }] as const;
export type ClientRowColor = (typeof CLIENT_ROW_COLORS)[number]["key"];
/** Row colour of a recipient in Agendamentos: only clients marked as requiring scheduling carry one. */
export function clientRowColor(cnpj: string | null | undefined, clients: { cnpj: string; cor?: string | null; necessita_agendamento?: boolean; ativo?: boolean }[]): ClientRowColor | null {
  const d = (cnpj ?? "").replace(/\D/g, "");
  if (!d) return null;
  const c = clients.find((x) => x.cnpj.replace(/\D/g, "") === d);
  if (!c || c.ativo === false || !c.necessita_agendamento) return null;
  return CLIENT_ROW_COLORS.find((o) => o.key === c.cor)?.key ?? null;
}
/** Same client for grouping: normalized recipient CNPJ, falling back to the original name when the XML has none. */
export function clientGroupKey(n: { cnpj_destinatario?: string | null; cliente?: string | null }) {
  const d = (n.cnpj_destinatario ?? "").replace(/\D/g, "");
  return d || `nome:${(n.cliente ?? "").trim().toUpperCase()}`;
}
