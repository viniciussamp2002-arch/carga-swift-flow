export function schedulingClientName(original: string, cnpj: string | null, clients: { cnpj: string; apelido: string }[]) {
  const digits = (s: string) => s.replace(/\D/g, "");
  return clients.find(c => digits(c.cnpj) === digits(cnpj ?? ""))?.apelido.trim() || original;
}/** Same client for grouping: normalized recipient CNPJ, falling back to the original name when the XML has none. */
export function clientGroupKey(n: { cnpj_destinatario?: string | null; cliente?: string | null }) {
  const d = (n.cnpj_destinatario ?? "").replace(/\D/g, "");
  return d || `nome:${(n.cliente ?? "").trim().toUpperCase()}`;
}
