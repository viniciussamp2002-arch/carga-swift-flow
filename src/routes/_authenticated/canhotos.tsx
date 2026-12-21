import { pageHead } from "@/lib/page-head";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, type DragEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Copy, Download, GripVertical, ImageOff, Search, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useSupplierNames } from "@/hooks/useSupplierNames";
import { useClientAliases } from "@/hooks/useClientAliases";
import { PageHeader } from "@/components/PageHeader";
import { NotaLink } from "@/components/Consulta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { canhotoFileName, currentCanhotoPath, dragDownloadUrl, filterCanhotos, type CanhotoFile } from "@/lib/canhotos";
import { UpdateCanhotoPhoto } from "@/components/UpdateCanhotoPhoto";
import { fmtDate } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/canhotos")({
  head: () => pageHead("Canhotos", "Fotos dos canhotos de entrega, com pesquisa pelo número da nota e arraste para outros sistemas."),
  component: CanhotosPage,
});

const PAGE = 24;
const ORIGEM: Record<string, string> = { escritorio: "Escritório", motorista: "Motorista" };

function CanhotosPage() {
  const supplierName = useSupplierNames();
  const alias = useClientAliases();
  const [q, setQ] = useState("");
  const [fornecedor, setFornecedor] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);

  const { data: raw = [], isLoading, error } = useQuery({
    queryKey: ["canhotos-arquivo"],
    queryFn: async () => {
      const all: any[] = [];
      for (let from = 0; ; from += 1000) {
        const r = await supabase.from("comprovantes")
          .select("id,storage_path,canhoto_foto_versoes(versao,storage_path),data_entrega,revisado_em,origem_envio,notas_fiscais:nota_id(id,numero,cliente,cnpj_destinatario,fornecedor,cnpj_emissor,cidade,uf)")
          .eq("status", "aprovado").eq("tipo_documento", "canhoto").not("nota_id", "is", null)
          .order("revisado_em", { ascending: false }).order("id").range(from, from + 999);
        if (r.error) throw r.error;
        all.push(...r.data); if (r.data.length < 1000) break;
      }
      return all;
    },
  });

  const files = useMemo<CanhotoFile[]>(() => raw.filter((c) => c.notas_fiscais).map((c) => {
    const n = c.notas_fiscais;
    return { id: c.id, path: currentCanhotoPath(c), notaId: n.id, numero: String(n.numero ?? ""), cliente: alias(n.cliente, n.cnpj_destinatario) ?? "", fornecedor: supplierName(n.fornecedor, n.cnpj_emissor) ?? "", cidade: [n.cidade, n.uf].filter(Boolean).join(" / "), data: c.data_entrega ?? null, origem: c.origem_envio };
  }), [raw, alias, supplierName]);
  const fornecedores = useMemo(() => [...new Set(files.map((f) => f.fornecedor).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [files]);
  const found = useMemo(() => filterCanhotos(fornecedor ? files.filter((f) => f.fornecedor === fornecedor) : files, q), [files, fornecedor, q]);
  const pages = Math.max(1, Math.ceil(found.length / PAGE));
  const current = Math.min(page, pages - 1);
  const shown = found.slice(current * PAGE, current * PAGE + PAGE);
  const active = shown.find((f) => f.id === selected) ?? (q.trim() || fornecedor ? shown[0] : undefined);

  // Signed in one request per page; the download name rides on the link so a dragged photo keeps "canhoto-NF-<número>".
  const { data: urls = {} } = useQuery({
    queryKey: ["canhotos-urls", shown.map((f) => `${f.id}:${f.path}`).join(",")],
    enabled: shown.length > 0, staleTime: 45 * 60 * 1000, refetchInterval: 45 * 60 * 1000,
    queryFn: async () => {
      const r = await supabase.storage.from("comprovantes").createSignedUrls(shown.map((f) => f.path), 3600);
      if (r.error) throw r.error;
      const out: Record<string, string> = {};
      for (const f of shown) {
        const u = r.data.find((d) => d.path === f.path)?.signedUrl;
        if (u) out[f.id] = `${u}&download=${encodeURIComponent(canhotoFileName(f.numero, f.path))}`;
      }
      return out;
    },
  });

  const onDrag = (e: DragEvent, f: CanhotoFile) => {
    const url = urls[f.id]; if (!url) return;
    e.dataTransfer.effectAllowed = "copy";
    e.dataTransfer.setData("DownloadURL", dragDownloadUrl(canhotoFileName(f.numero, f.path), url));
  };
  async function copiar(f: CanhotoFile) {
    const url = urls[f.id]; if (!url) return;
    try {
      const bmp = await createImageBitmap(await (await fetch(url)).blob());
      const canvas = document.createElement("canvas"); canvas.width = bmp.width; canvas.height = bmp.height;
      canvas.getContext("2d")?.drawImage(bmp, 0, 0);
      const png = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"));
      if (!png) throw new Error("sem imagem");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      toast.success(`Canhoto da NF ${f.numero} copiado — cole com Ctrl+V`);
    } catch { toast.error("Não foi possível copiar a imagem neste navegador"); }
  }

  return (
    <div>
      <PageHeader title="Canhotos" subtitle={`${found.length} de ${files.length} canhoto(s) · clique, segure e arraste a foto para onde quiser anexar`} />
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input autoFocus aria-label="Pesquisar canhoto" placeholder="Número da nota, cliente ou cidade" className="pl-8 pr-8" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); setSelected(null); }} />
          {q && <button type="button" aria-label="Limpar pesquisa" className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground" onClick={() => { setQ(""); setPage(0); setSelected(null); }}><X className="h-4 w-4" /></button>}
        </div>
        <select aria-label="Fornecedor" className="h-9 rounded-md border bg-background px-2 text-sm max-w-full" value={fornecedor} onChange={(e) => { setFornecedor(e.target.value); setPage(0); setSelected(null); }}>
          <option value="">Todos os fornecedores</option>
          {fornecedores.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
        {pages > 1 && <div className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
          <Button size="icon" variant="outline" className="h-8 w-8" disabled={current === 0} onClick={() => setPage(current - 1)} aria-label="Página anterior"><ChevronLeft className="h-4 w-4" /></Button>
          <span className="px-1 tabular-nums">{current + 1} / {pages}</span>
          <Button size="icon" variant="outline" className="h-8 w-8" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} aria-label="Próxima página"><ChevronRight className="h-4 w-4" /></Button>
        </div>}
      </div>

      {error ? <p className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive-ink">Não foi possível carregar os canhotos.</p>
        : isLoading ? <p className="p-6 text-sm text-muted-foreground">Carregando canhotos…</p>
        : !found.length ? <div className="rounded-md border bg-card p-10 text-center text-sm text-muted-foreground"><ImageOff className="h-8 w-8 mx-auto mb-2 opacity-50" />{files.length ? "Nenhum canhoto encontrado para esta pesquisa." : "Nenhum canhoto aprovado ainda."}</div>
        : <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(320px,38%)] items-start">
          <ul className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2 rounded-md border bg-card p-2" aria-label="Canhotos">
            {shown.map((f) => {
              const url = urls[f.id]; const on = active?.id === f.id;
              return <li key={f.id}>
                <button type="button" aria-pressed={on} aria-label={`Canhoto da NF ${f.numero}`} onClick={() => setSelected(f.id)} className={`block w-full rounded-md border p-1.5 text-left transition-colors ${on ? "border-primary bg-primary/10 ring-1 ring-primary" : "border-transparent hover:bg-muted"}`}>
                  <span className="block aspect-[4/3] w-full overflow-hidden rounded bg-muted">
                    {url && <img src={url} alt={`Canhoto da NF ${f.numero}`} width={320} height={240} loading="lazy" decoding="async" draggable onDragStart={(e) => onDrag(e, f)} className="h-full w-full object-cover cursor-grab active:cursor-grabbing" />}
                  </span>
                  <span className="mt-1 block truncate font-mono text-xs font-semibold">NF {f.numero}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{f.cliente || "—"}</span>
                </button>
              </li>;
            })}
          </ul>

          <aside className="rounded-md border bg-card p-3 lg:sticky lg:top-3" aria-label="Canhoto selecionado">
            {active ? <>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <h2 className="text-base font-bold mr-auto">NF <NotaLink id={active.notaId} numero={active.numero} className="font-mono" /></h2>
                <Button size="sm" variant="outline" onClick={() => void copiar(active)} disabled={!urls[active.id]}><Copy className="h-4 w-4" />Copiar imagem</Button>
                <Button size="sm" variant="outline" disabled={!urls[active.id]} onClick={() => { const u = urls[active.id]; if (u) window.location.href = u; }}><Download className="h-4 w-4" />Baixar</Button>
                <UpdateCanhotoPhoto key={active.id} canhoto={active} />
              </div>
              <div className="rounded-md border-2 border-dashed bg-muted/50 p-1.5">
                {urls[active.id] ? <img key={active.id} src={urls[active.id]} alt={`Canhoto da NF ${active.numero} ampliado`} draggable onDragStart={(e) => onDrag(e, active)} className="mx-auto max-h-[62vh] w-auto max-w-full object-contain cursor-grab active:cursor-grabbing" /> : <div className="h-64" />}
              </div>
              <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground"><GripVertical className="h-3.5 w-3.5" />Clique na foto, segure e arraste até o campo de anexo do outro sistema.</p>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                <div className="col-span-2"><dt className="text-[11px] text-muted-foreground">Cliente</dt><dd className="font-medium break-words">{active.cliente || "—"}</dd></div>
                <div className="col-span-2"><dt className="text-[11px] text-muted-foreground">Fornecedor</dt><dd className="font-medium break-words">{active.fornecedor || "—"}</dd></div>
                <div><dt className="text-[11px] text-muted-foreground">Cidade</dt><dd className="font-medium">{active.cidade || "—"}</dd></div>
                <div><dt className="text-[11px] text-muted-foreground">Entrega</dt><dd className="font-medium">{active.data ? fmtDate(active.data) : "—"}</dd></div>
                <div><dt className="text-[11px] text-muted-foreground">Enviado por</dt><dd className="font-medium">{ORIGEM[active.origem] ?? active.origem}</dd></div>
                <div><dt className="text-[11px] text-muted-foreground">Arquivo</dt><dd className="font-mono text-xs break-all">{canhotoFileName(active.numero, active.path)}</dd></div>
              </dl>
            </> : <p className="py-16 text-center text-sm text-muted-foreground">Pesquise o número da nota ou clique em um canhoto para ver a foto.</p>}
          </aside>
        </div>}
    </div>
  );
}
