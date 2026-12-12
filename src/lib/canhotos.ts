/** One approved delivery receipt photo, as listed in the Canhotos explorer. Presentation only. */
export type CanhotoFile = { id: string; path: string; notaId: string; numero: string; cliente: string; fornecedor: string; cidade: string; data: string | null; origem: string };

const bare = (v: string) => v.replace(/\D/g, "").replace(/^0+/, "");
const plain = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** File name the photo carries when dragged, copied or downloaded: always tells which note it belongs to. */
export function canhotoFileName(numero: string, path: string): string {
  const ext = /\.(jpe?g|png|webp|heic|pdf)$/i.exec(path)?.[1]?.toLowerCase() ?? "jpg";
  return `canhoto-NF-${numero.replace(/[^\w-]/g, "") || "sem-numero"}.${ext}`;
}

/** Search of the explorer: digits look for the note number (exact number first), text looks at client, supplier and city. */
export function filterCanhotos<T extends CanhotoFile>(rows: T[], term: string): T[] {
  const q = term.trim();
  if (!q) return rows;
  if (/^[\d.\s-]+$/.test(q)) {
    const n = bare(q);
    if (!n) return rows;
    const hits = rows.filter((r) => bare(r.numero).includes(n));
    return [...hits.filter((r) => bare(r.numero) === n), ...hits.filter((r) => bare(r.numero) !== n)];
  }
  const t = plain(q);
  return rows.filter((r) => [r.numero, r.cliente, r.fornecedor, r.cidade].some((v) => plain(v).includes(t)));
}

/** Chrome's drag payload that lets a photo be dropped on the desktop or a folder with the right name. */
export const dragDownloadUrl = (name: string, url: string) => `${/\.png$/i.test(name) ? "image/png" : "image/jpeg"}:${name}:${url}`;
