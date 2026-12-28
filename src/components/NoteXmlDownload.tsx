import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileDown } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { obterMeuDanfe } from "@/lib/meudanfe.functions";
import { downloadBlob } from "@/lib/occurrence-pdf";
import { collectNoteXmls, xmlDownload, type XmlFailure, type XmlNote } from "@/lib/note-xml-download";

type Nota = XmlNote & { grupo_importacao?: string | null };

/** Downloads the NF-e XML of the note, or of every note imported in the same group, to issue the CT-e. Read-only. */
export function NoteXmlDownload({ nota }: { nota: Nota }) {
  const get = useServerFn(obterMeuDanfe);
  const [busy, setBusy] = useState(false);
  const [failures, setFailures] = useState<XmlFailure[]>([]);
  const { data: grupo = [] } = useQuery({
    queryKey: ["consulta-nota-grupo-xml", nota.grupo_importacao], enabled: !!nota.grupo_importacao,
    queryFn: async () => {
      const r = await supabase.from("notas_fiscais").select("id,numero,chave_nfe").eq("grupo_importacao", nota.grupo_importacao ?? "").order("numero");
      if (r.error) throw r.error;
      return r.data as XmlNote[];
    },
  });
  const notas = grupo.length > 1 ? grupo : [nota];
  const missing = failures.flatMap((f) => f.key ? [f.key] : []);
  /** `paid` holds the keys the user explicitly asked MeuDANFE to search (about R$ 0,03 each); every other key is only read. */
  async function run(paid: string[] = []) {
    setBusy(true); setFailures([]);
    try {
      const r = await collectNoteXmls(notas, async (key) => {
        const res = await get({ data: { key, format: "xml", requestSearch: paid.includes(key) } });
        return res.ok ? { ok: true, content: res.content } : { ok: false, message: res.message, status: res.status };
      });
      setFailures(r.failures);
      const d = xmlDownload(r.files, `xml-notas-${notas.map((n) => n.numero).filter(Boolean).slice(0, 3).join("-")}${notas.length > 3 ? "-e-outras" : ""}.zip`);
      if (!d) { toast.error(notas.length > 1 ? "Nenhum XML disponível para estas notas" : "XML não disponível para esta nota"); return; }
      downloadBlob(new Blob([d.bytes as BlobPart], { type: d.type }), d.name);
      if (r.failures.length) toast.warning(`${r.files.length} XML(s) baixado(s); ${r.failures.length} nota(s) ficaram de fora`);
      else toast.success(r.files.length > 1 ? `${r.files.length} XMLs baixados em um arquivo ZIP` : "XML baixado");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível baixar os XMLs"); }
    finally { setBusy(false); }
  }
  return <div className="mb-2">
    <Button size="sm" variant="outline" disabled={busy} onClick={() => run()}><FileDown className="h-4 w-4" />
      {busy ? "Baixando…" : notas.length > 1 ? `Baixar XML das ${notas.length} notas do agrupamento` : "Baixar XML da nota"}</Button>
    {notas.length > 1 && <p className="mt-1 text-xs text-muted-foreground">NF {notas.map((n) => n.numero).join(", ")}</p>}
    {failures.length > 0 && <ul className="mt-1 text-xs text-destructive-ink">{failures.map((f, i) => <li key={i}>NF {f.numero}: {f.motivo}</li>)}</ul>}
    {missing.length > 0 && <div className="mt-2 rounded-md border bg-muted/40 p-2 text-xs space-y-1">
      <p>{missing.length} nota(s) ainda não estão na conta MeuDANFE. A consulta pode custar R$ 0,03 por nota.</p>
      <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy} onClick={() => run(missing)}>Solicitar consulta no MeuDANFE ({missing.length})</Button>
    </div>}
  </div>;
}
