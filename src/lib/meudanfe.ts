/** Only complete numeric NF-e keys; camera reads never silently strip letters. */
export function normalizeAccessKey(value: string) { return value.replace(/\s/g, ""); }
export function isNfeAccessKey(value: string) {
  const key = normalizeAccessKey(value);
  if (!/^\d{44}$/.test(key) || key.slice(20, 22) !== "55") return false;
  let total = 0, weight = 2;
  for (let i = 42; i >= 0; i--) {
    total += Number(key.charAt(i)) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const remainder = total % 11;
  return Number(key.charAt(43)) === (remainder < 2 ? 0 : 11 - remainder);
}
export function officeCanUseDanfe(active: string | null, roles: string[]) {
  return active === "ativo" && roles.some(r => r === "administrador" || r === "operacional" || r === "financeiro" || r === "consulta" || r === "conferente");
}
/** A paid search is always an explicit option for a valid key without XML, not tied to a provider error code. */
export function danfeSearchAction(key: string, hasXml: boolean, requested: boolean, canWrite: boolean) {
  if (!canWrite || hasXml || !isNfeAccessKey(key)) return null;
  return requested ? "verify" : "request";
}
export function readDanfePayload(payload: unknown, format: "xml" | "da") {
  if (!payload || typeof payload !== "object" || !("data" in payload) || typeof payload.data !== "string") throw new Error("Resposta inválida do MeuDANFE");
  const content = payload.data;
  if (content.length > 16 * 1024 * 1024) throw new Error("Documento acima do limite de 16 MB");
  if (format === "xml" && !content.trimStart().startsWith("<")) throw new Error("XML inválido retornado pelo MeuDANFE");
  if (format === "da" && !content.startsWith("JVBERi0")) throw new Error("PDF inválido retornado pelo MeuDANFE");
  return content;
}
