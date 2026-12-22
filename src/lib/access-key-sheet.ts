import * as XLSX from "xlsx";
import { isNfeAccessKey, normalizeAccessKey } from "./meudanfe";

export function accessKeyTemplate() {
  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([["Chave de acesso"], ...Array.from({ length: 100 }, () => [""])]);
  sheet["!cols"] = [{ wch: 52 }];
  for (let row = 2; row <= 101; row++) sheet[`A${row}`] = { t: "s", v: "", z: "@" };
  XLSX.utils.book_append_sheet(wb, sheet, "Chaves");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["Como preencher"],
    ["Cole uma chave de NF-e de 44 dígitos por linha na coluna Chave de acesso da aba Chaves."],
    ["Mantenha a coluna no formato Texto: números no Excel perdem dígitos e não podem ser recuperados."],
    ["Não altere o cabeçalho. Linhas vazias são ignoradas e chaves repetidas são consultadas uma só vez."],
    ["Após carregar o arquivo, escolha Individual ou Agrupado por cliente na janela de importação."],
    ["A busca em lote consulta apenas XMLs disponíveis; a consulta paga das que faltarem só é feita quando você clicar em Solicitar consulta no MeuDANFE."],
  ]), "Instruções");
  return wb;
}

export function readAccessKeySheet(wb: XLSX.WorkBook) {
  const name = wb.SheetNames.find(n => n === "Chaves") ?? wb.SheetNames[0];
  const sheet = name ? wb.Sheets[name] : undefined;
  if (!sheet) throw new Error("A planilha não possui uma aba de chaves");
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", raw: true });
  const header = rows[0] ?? [];
  const column = header.findIndex(v => typeof v === "string" && v.trim().toLocaleLowerCase("pt-BR") === "chave de acesso");
  if (column < 0) throw new Error('Use a planilha modelo com a coluna "Chave de acesso"');
  const keys: string[] = [], errors: string[] = []; const seen = new Set<string>();
  let duplicates = 0;
  for (let i = 1; i < rows.length; i++) {
    const value = rows[i]?.[column];
    if (value == null || value === "" || (typeof value === "string" && !value.trim())) continue;
    if (typeof value !== "string") { errors.push(`Linha ${i + 1}: chave salva como número. Cole novamente a chave original em uma célula de formato Texto.`); continue; }
    const key = normalizeAccessKey(value);
    if (!isNfeAccessKey(key)) { errors.push(`Linha ${i + 1}: chave de NF-e inválida (44 dígitos e dígito verificador válido).`); continue; }
    if (seen.has(key)) { duplicates++; continue; }
    seen.add(key); keys.push(key);
  }
  if (!keys.length && !errors.length) errors.push("Preencha ao menos uma chave na aba Chaves");
  return { keys, errors, duplicates };
}

type Lookup = (key: string) => Promise<{ ok: true; content: string } | { ok: false; message: string; status?: number }>;
/** `status` is the provider answer for a failed key: 404 = not in the account yet, 202 = paid search requested and still running. */
export type KeyBatchResult = { key: string; content?: string; error?: string; status?: number };
/** Keys the account does not have yet: only these may be sent to a paid search, and only when the user asks. */
export const missingKeys = (results: KeyBatchResult[]) => results.filter(r => r.status === 404).map(r => r.key);
/** Keys whose requested search has not answered yet; checking them again is free. */
export const waitingKeys = (results: KeyBatchResult[]) => results.filter(r => r.status === 202).map(r => r.key);
/** Puts new answers over the earlier ones for the same keys, keeping the list order and the untouched keys. */
export function replaceResults(previous: KeyBatchResult[], updates: KeyBatchResult[]) {
  const byKey = new Map(updates.map(r => [r.key, r]));
  return previous.map(r => byKey.get(r.key) ?? r);
}
/** One consultation per unique key, continuing after a missing document or provider failure. */
export async function lookupAccessKeys(keys: string[], lookup: Lookup, validate: (xml: string, key: string) => void, progress: (results: KeyBatchResult[]) => void) {
  const results: KeyBatchResult[] = [];
  for (const key of new Set(keys)) {
    try {
      const result = await lookup(key);
      if (result.ok) { validate(result.content, key); results.push({ key, content: result.content }); }
      else results.push({ key, error: result.message, ...(result.status ? { status: result.status } : {}) });
    } catch (e) { results.push({ key, error: e instanceof Error ? e.message : "Não foi possível consultar esta chave" }); }
    progress([...results]);
  }
  return results;
}
