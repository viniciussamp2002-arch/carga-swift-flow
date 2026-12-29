import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PackageSearch } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NotaLink } from "@/components/Consulta";
import { useClientAliases } from "@/hooks/useClientAliases";
import { fmtBRL, fmtNum } from "@/lib/format";
import { obterMeuDanfe } from "@/lib/meudanfe.functions";
import { isNfeAccessKey } from "@/lib/meudanfe";
import { fiscalItems } from "@/lib/returns-rules";
import { loadProductResults, matchingProductDetails, readProductDetails, type ProductNote } from "@/lib/load-product-search";
import type { NFeItem } from "@/lib/xml-parser";

export function LoadProductSearch({ notas, loadLabel }: { notas: ProductNote[]; loadLabel: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button size="sm" variant="outline" disabled={!notas.length} onClick={() => setOpen(true)}><PackageSearch className="mr-1 h-4 w-4" />Pesquisar produtos</Button>
    {open && <ProductSearchDialog notas={notas} loadLabel={loadLabel} onClose={() => setOpen(false)} />}
  </>;
}

function ProductSearchDialog({ notas, loadLabel, onClose }: { notas: ProductNote[]; loadLabel: string; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const results = useMemo(() => loadProductResults(notas, query), [notas, query]);
  const missing = notas.filter(note => !fiscalItems(note.itens_xml).length);
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="w-[calc(100%-1rem)] max-w-5xl max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
      <DialogHeader><DialogTitle>Produtos da carga de entrada</DialogTitle><DialogDescription>Transporte {loadLabel}. Consulte itens por nota, cliente e preço, sem alterar a operação.</DialogDescription></DialogHeader>
      <div className="space-y-1"><Label htmlFor="load-product-query">Pesquisar por código ou nome do produto</Label><Input id="load-product-query" placeholder="Ex.: código do item ou cajuína" autoComplete="off" value={query} onChange={e => setQuery(e.target.value)} /></div>
      <p className="text-xs text-muted-foreground">{results.length} item(ns) encontrado(s). Os preços são consultados no XML original pelo MeuDANFE, sem solicitar busca paga.</p>
      {!!missing.length && <p className="text-xs text-warning-ink">{missing.length} nota(s) sem itens armazenados: {missing.map(n => n.numero).join(", ")}. Elas não entram nesta pesquisa.</p>}
      <div className="space-y-2" aria-label="Resultados da pesquisa de produtos">
        {results.map(({ note, item }) => <ProductRow key={`${note.id}|${item.numero}`} note={note} item={item} />)}
        {!results.length && <p className="p-3 text-sm text-muted-foreground">Nenhum produto encontrado nesta carga.</p>}
      </div>
    </DialogContent>
  </Dialog>;
}

function ProductRow({ note, item }: { note: ProductNote; item: NFeItem }) {
  const alias = useClientAliases();
  const getXml = useServerFn(obterMeuDanfe);
  const [enabled, setEnabled] = useState(false);
  const key = note.chave_nfe ?? "";
  const validKey = isNfeAccessKey(key);
  const xml = useQuery({
    queryKey: ["consulta-produtos-xml", key], enabled: enabled && validKey, staleTime: 5 * 60 * 1000, retry: false,
    queryFn: async () => {
      const result = await getXml({ data: { key, format: "xml", requestSearch: false } });
      if (!result.ok) throw new Error(result.message);
      return readProductDetails(result.content, key);
    },
  });
  const detail = xml.data ? matchingProductDetails(xml.data, item) : undefined;
  const price = (value: number | null | undefined) => value == null ? "Não disponível" : fmtBRL(value);
  return <article className="rounded border bg-card p-3 text-sm space-y-2" aria-label={`Item ${item.codigo} da NF ${note.numero}`}>
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"><div className="min-w-0"><strong className="break-words">{item.descricao}</strong><div className="text-xs text-muted-foreground">Código {item.codigo} · Item {item.numero} · NF <NotaLink id={note.id} numero={note.numero} /></div></div><span className="shrink-0 font-semibold">{fmtNum(item.quantidade, 2)} {item.unidade}</span></div>
    <div className="text-xs break-words">{alias(note.cliente, note.cnpj_destinatario)} · {[note.cidade, note.uf].filter(Boolean).join(" / ") || "Cidade não informada"}<div className="text-muted-foreground">Fornecedor: {note.fornecedor || "Não informado"}</div></div>
    <dl className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs"><div><dt className="text-muted-foreground">Preço unitário</dt><dd className="font-semibold">{price(detail?.preco)}</dd></div><div><dt className="text-muted-foreground">Valor total do item</dt><dd className="font-semibold">{price(detail?.total)}</dd></div><div><dt className="text-muted-foreground">NCM</dt><dd>{detail?.ncm || "—"}</dd></div><div><dt className="text-muted-foreground">CFOP</dt><dd>{detail?.cfop || "—"}</dd></div><div><dt className="text-muted-foreground">Código de barras</dt><dd className="break-all">{detail?.ean || "—"}</dd></div></dl>
    {validKey ? <Button size="sm" variant="outline" disabled={xml.isFetching} onClick={() => { if (enabled) void xml.refetch(); else setEnabled(true); }}>{xml.isFetching ? "Consultando XML…" : xml.data ? "Atualizar dados do XML" : "Consultar preço e dados do XML"}</Button> : <p className="text-xs text-muted-foreground">Nota sem chave de acesso válida para consultar preços no XML.</p>}
    {xml.error && <p role="status" className="text-xs text-warning-ink">{xml.error.message}. Os dados registrados do item continuam disponíveis.</p>}
    {xml.data && !detail && <p className="text-xs text-warning-ink">Este item não corresponde a uma linha única no XML. Nenhum preço foi atribuído.</p>}
  </article>;
}