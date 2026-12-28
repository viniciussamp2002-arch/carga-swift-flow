import { strToU8, zipSync } from "fflate";
import { isNfeAccessKey, normalizeAccessKey } from "./meudanfe";

export type XmlNote = { id: string; numero?: string | null; chave_nfe?: string | null };
export type XmlFile = { name: string; content: string };
/** `key` is set only when the provider answered that the note is not in the account yet (404): the one case a paid search can solve. */
export type XmlFailure = { numero: string; motivo: string; key?: string };
type Lookup = (key: string) => Promise<{ ok: true; content: string } | { ok: false; message: string; status?: number }>;

const label = (n: XmlNote) => String(n.numero ?? "").trim() || "sem número";
/** File name the CT-e emitter recognizes: NF number first, access key after it. */
export const xmlFileName = (numero: string, key: string) => `NF-${numero.replace(/[^\w.-]/g, "_")}-${key}.xml`;

/**
 * Fetches the stored XML of each note, one at a time, and keeps going when one fails.
 * Never asks for a paid search by itself: a note that is not in the account yet is only reported, with its key.
 */
export async function collectNoteXmls(notes: XmlNote[], lookup: Lookup) {
  const files: XmlFile[] = [], failures: XmlFailure[] = []; const seen = new Set<string>();
  for (const n of notes) {
    const key = normalizeAccessKey(n.chave_nfe ?? "");
    if (!key) { failures.push({ numero: label(n), motivo: "Nota sem chave de acesso" }); continue; }
    if (!isNfeAccessKey(key)) { failures.push({ numero: label(n), motivo: "Chave de acesso inválida" }); continue; }
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      const r = await lookup(key);
      if (!r.ok) { failures.push({ numero: label(n), motivo: r.message, ...(r.status === 404 ? { key } : {}) }); continue; }
      if (!r.content.includes(key)) { failures.push({ numero: label(n), motivo: "XML de outra nota" }); continue; }
      files.push({ name: xmlFileName(label(n), key), content: r.content });
    } catch (e) { failures.push({ numero: label(n), motivo: e instanceof Error ? e.message : "Falha ao buscar o XML" }); }
  }
  return { files, failures };
}

/** One XML goes out as it is; several go together in a single ZIP. */
export function xmlDownload(files: XmlFile[], zipName: string): { name: string; bytes: Uint8Array; type: string } | null {
  const first = files[0];
  if (!first) return null;
  if (files.length === 1) return { name: first.name, bytes: strToU8(first.content), type: "application/xml" };
  return { name: zipName, bytes: zipSync(Object.fromEntries(files.map((f) => [f.name, strToU8(f.content)]))), type: "application/zip" };
}
