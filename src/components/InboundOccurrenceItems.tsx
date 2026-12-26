import { useSupplierNames } from "@/hooks/useSupplierNames";
import { Fragment, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { OcorrenciaBadge, RegistrarOcorrencia, useOcorrencias } from "./Ocorrencias";
import { parseNFeXml, unitLabel, type NFeItem } from "@/lib/xml-parser";
import { validateAffectedQuantity } from "@/lib/occurrence-rules";
import { searchOccurrenceProducts, type OccurrenceProductResult } from "@/lib/occurrence-product-search";
import type { ReceivingNote } from "@/lib/receiving-rules";
import { fmtNum } from "@/lib/format";
import { ChevronDown, ChevronRight, Plus, Search, Upload } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

type ProductSelection = { note: ReceivingNote; item: NFeItem };

export function InboundOccurrenceItems({ notes, transporte, etapa = "recebimento", readOnly = false }: { notes: ReceivingNote[]; transporte?: string; etapa?: string; readOnly?: boolean }) {
  const map = useOcorrencias();
  const supplierName = useSupplierNames();
  const { canWrite } = useAuth();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [productSearch, setProductSearch] = useState("");
  const writable = canWrite && !readOnly;
  const results = searchOccurrenceProducts(notes, productSearch);

  return <div className="space-y-3">
    <div className="relative max-w-md">
      <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
      <Input aria-label="Pesquisar produto nas notas" className="pl-8" placeholder="Código ou nome do produto..." value={productSearch} onChange={e => setProductSearch(e.target.value)} />
    </div>
    {productSearch.trim() ? <ProductSearchResults key={productSearch.trim()} results={results} transporte={transporte} etapa={etapa} writable={writable} /> : <div className="overflow-auto"><table className="table-erp"><thead><tr><th>NF</th><th>Fornecedor</th><th>Cliente</th><th>Ocorrências</th></tr></thead><tbody>{notes.map(n => <Fragment key={n.id}><tr className={map.has(n.id) ? "occurrence-row" : ""} onClick={() => setExpanded(expanded === n.id ? null : n.id)}><td><Button variant="ghost" size="sm" aria-expanded={expanded === n.id}>{expanded === n.id ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}NF {n.numero}</Button></td><td>{supplierName(n.fornecedor, n.cnpj_emissor)}</td><td>{n.cliente}</td><td><OcorrenciaBadge nota={n} etapa={etapa} />{!map.has(n.id) && "Sem ocorrência"}</td></tr>{expanded === n.id && <tr><td colSpan={4}><ProductItems note={n} transporte={transporte} etapa={etapa} writable={writable} /></td></tr>}</Fragment>)}</tbody></table></div>}
  </div>;
}

function ProductSearchResults({ results, transporte, etapa, writable }: { results: OccurrenceProductResult[]; transporte?: string; etapa: string; writable: boolean }) {
  const [selected, setSelected] = useState<ProductSelection | null>(null);
  if (!results.length) return <p className="text-sm text-muted-foreground">Nenhum produto encontrado. Confira o código ou o nome.</p>;
  const selectedKey = selected ? `${selected.note.id}:${selected.item.numero}` : null;
  return <div className="space-y-3">
    <p className="text-xs text-muted-foreground">{results.length} produto(s) encontrado(s). Selecione um item para registrar a ocorrência.</p>
    <div className="overflow-auto"><table className="table-erp"><thead><tr><th></th><th>Produto</th><th>Código</th><th>NF</th><th>Cliente</th><th>Quantidade</th><th>Unidade</th></tr></thead><tbody>{results.map(({ note, item }) => {
      const key = `${note.id}:${item.numero}`;
      return <tr key={key} className={selectedKey === key ? "bg-muted" : undefined} onClick={() => setSelected({ note, item })}>
        <td><Checkbox aria-label={`Selecionar produto ${item.codigo} da NF ${note.numero}`} disabled={!writable} checked={selectedKey === key} /></td>
        <td className="!whitespace-normal min-w-40">{item.descricao}</td><td>{item.codigo}</td><td className="font-mono">NF {note.numero}</td><td>{note.cliente || "—"}</td><td>{fmtNum(item.quantidade)}</td><td>{unitLabel(item.unidade)}</td>
      </tr>;
    })}</tbody></table></div>
    {selected && writable && <ProductOccurrenceAction key={`${selected.note.id}:${selected.item.numero}`} note={selected.note} item={selected.item} transporte={transporte} etapa={etapa} />}
  </div>;
}

function ProductItems({ note, transporte, etapa, writable }: { note: ReceivingNote; transporte?: string; etapa: string; writable: boolean }) {
  const items = Array.isArray(note.itens_xml) ? note.itens_xml as NFeItem[] : [];
  const [selected, setSelected] = useState<NFeItem | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  async function recover(file: File) {
    setBusy(true);
    try {
      const parsed = parseNFeXml(await file.text());
      if ("error" in parsed) throw new Error(parsed.error);
      if (parsed.chave_nfe !== note.chave_nfe) throw new Error("O XML não corresponde a esta nota fiscal");
      const r = await supabase.rpc("recuperar_itens_xml", { _nota: note.id, _chave: parsed.chave_nfe, _itens: JSON.parse(JSON.stringify(parsed.itens_xml)) });
      if (r.error) throw r.error;
      qc.invalidateQueries({ queryKey: ["carga-entrada", note.carga_entrada_id] });
      toast.success("Produtos recuperados sem duplicar a nota");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível recuperar os produtos"); } finally { setBusy(false); }
  }
  if (!items.length) return <div className="space-y-2"><p className="text-sm">Produtos não disponíveis no registro antigo. Selecione o XML original desta NF.</p>{writable && <><input type="file" accept=".xml" hidden ref={input} onChange={e => { const file = e.target.files?.[0]; if (file) void recover(file); e.target.value = ""; }} /><Button variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}><Upload className="h-4 w-4" />Recuperar produtos do XML</Button></>}</div>;
  return <div className="space-y-3"><table className="table-erp"><thead><tr><th></th><th>Código</th><th>Produto</th><th>Quantidade</th><th>Unidade</th></tr></thead><tbody>{items.map(item => <tr key={item.numero} onClick={() => setSelected(item)}><td><Checkbox aria-label={`Selecionar produto ${item.codigo}`} disabled={!writable} checked={selected?.numero === item.numero} /></td><td>{item.codigo}</td><td className="!whitespace-normal min-w-40">{item.descricao}</td><td>{fmtNum(item.quantidade)}</td><td>{unitLabel(item.unidade)}</td></tr>)}</tbody></table>{selected && writable && <ProductOccurrenceAction key={selected.numero} note={note} item={selected} transporte={transporte} etapa={etapa} />}</div>;
}

function ProductOccurrenceAction({ note, item, transporte, etapa }: { note: ReceivingNote; item: NFeItem; transporte?: string; etapa: string }) {
  const [quantity, setQuantity] = useState("");
  const [create, setCreate] = useState(false);
  return <div className="flex flex-wrap items-end gap-2 rounded-md border bg-muted p-3">
    <p className="w-full text-sm">Selecionado: NF {note.numero} · {item.codigo} · {item.descricao}</p>
    <label className="text-sm">Quantidade afetada ({unitLabel(item.unidade)})<Input aria-label="Quantidade afetada do produto" type="number" min="0" step="any" value={quantity} onChange={e => setQuantity(e.target.value)} /></label>
    <Button size="sm" onClick={() => { try { validateAffectedQuantity(Number(quantity)); setCreate(true); } catch (e) { toast.error(e instanceof Error ? e.message : "Quantidade inválida"); } }}><Plus className="h-4 w-4" />Registrar Ocorrência</Button>
    {create && <RegistrarOcorrencia nota={note} item={item} quantidadeAfetada={Number(quantity)} transporte={transporte} etapa={etapa} onClose={() => setCreate(false)} />}
  </div>;
}
