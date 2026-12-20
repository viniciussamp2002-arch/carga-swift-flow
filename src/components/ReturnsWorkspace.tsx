import { useSupplierNames } from "@/hooks/useSupplierNames";
import { useState } from "react";
import { FilterTh } from "@/components/ColumnFilter";
import { applyColumnFilters, cascadeOptions, hasActiveFilters, sortRows, type ColFilters, type ColSort } from "@/lib/column-filters";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { returnsOptions } from "@/lib/returns-data";
import { fiscalItems, RETURN_REASONS, RETURN_CLASSES, returnBalance, palletContents, overInvoiced } from "@/lib/returns-rules";
import { WriteOffButton, CollectionsTab, ExitsHistory } from "@/components/ReturnsStock";
import { NotaLink } from "@/components/Consulta";
import { ReturnWeightButton } from "@/components/ReturnWeight";
import { returnPalletPdf, pickupReceiptPdf, type PickupItem } from "@/lib/returns-label";
import { totalsByUnit } from "@/lib/load-map";
import { downloadBlob } from "@/lib/occurrence-pdf";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { Link } from "@tanstack/react-router";
import { Printer, Eye, FileText, Plus, Trash2, X } from "lucide-react";
import { fmtDateTime, fmtNum } from "@/lib/format";
import { toast } from "sonner";

type WorkspaceData = Awaited<ReturnType<NonNullable<typeof returnsOptions.queryFn>>>;
export function ReturnsWorkspace({ stock = false }: { stock?: boolean }) {
  const { canWrite } = useAuth();
  const supplierName = useSupplierNames();
  const { data } = useSuspenseQuery(returnsOptions);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<any>(null);
  const [filter, setFilter] = useState("todos");
  const [picked, setPicked] = useState<string[]>([]);
  const [novo, setNovo] = useState(false);
  const [aba, setAba] = useState<"estoque" | "saidas" | "comprovantes">("estoque");
  const [classF, setClassF] = useState("todas");
  const [fornF, setFornF] = useState("todos");
  const [cf, setCf] = useState<ColFilters>({});
  const [sort, setSort] = useState<ColSort>(null);
  if (!canWrite) return <p>Acesso não autorizado.</p>;
  const manuais = data.returns.filter(r => !r.comprovante_id && r.origem === "manual" && `D${r.controle} ${r.numero_nf} ${r.numero_origem} ${r.fornecedor} ${supplierName(r.fornecedor)} ${r.cliente}`.toLowerCase().includes(search.toLowerCase()) && (filter === "todos" || r.documental === filter));
  const motoristaNome = (id: string | null) => data.motoristas.find((m: any) => m.id === id)?.nome ?? "—";
  const docs = data.docs.filter(p => { const d = data.returns.find(r => r.comprovante_id === p.id); const n = data.notes.find(n => n.id === d?.nota_origem_id); return `${d?.numero_nf ?? ""} ${n?.numero ?? ""} ${n?.fornecedor ?? ""} ${supplierName(n?.fornecedor, n?.cnpj_emissor)} ${n?.cliente ?? ""} ${p.motoristas?.nome ?? ""}`.toLowerCase().includes(search.toLowerCase()) && (filter === "todos" || (d?.documental ?? "pendente") === filter); });
  const stockItems = data.items.filter(i => { const d = data.returns.find(r => r.id === i.devolucao_id); const n = data.notes.find(n => n.id === d?.nota_origem_id); return d?.documental === "tratada" && (classF === "todas" || i.motivo === classF) && (fornF === "todos" || (n?.fornecedor ?? d.fornecedor) === fornF) && `${d.numero_nf} ${n?.numero} ${n?.fornecedor} ${supplierName(n?.fornecedor, n?.cnpj_emissor)} ${n?.cliente} ${i.codigo} ${i.descricao} ${i.lote} ${i.validade ?? ""}`.toLowerCase().includes(search.toLowerCase()); });
  const fornecedoresEstoque = [...new Set(data.items.map(i => { const d = data.returns.find(r => r.id === i.devolucao_id); return data.notes.find(n => n.id === d?.nota_origem_id)?.fornecedor ?? d?.fornecedor; }).filter(Boolean))].sort() as string[];
  const returnColumns = [
    ["controle", "Controle / NF devolução"], ["origem", "NF origem"], ["fornecedor", "Fornecedor"], ["cliente", "Cliente"],
    ["motorista", "Motorista / carga"], ["data", "Data"], ["documental", "Documental"], ["prestacao", "Prestação de contas"], ["recebimento", "Recebimento físico / estoque"],
  ] as const;
  const stockColumns = [
    ["nf", "NF devolução / origem"], ["fornecedor", "Fornecedor"], ["cliente", "Cliente"], ["produto", "Produto / código"], ["unidade", "Unidade"],
    ["classificacao", "Classificação"], ["lote", "Lote / validade"], ["controle", "Controle"], ["recebida", "Recebida"], ["retirada", "Retirada"],
    ["reservada", "Reservada"], ["disponivel", "Disponível"], ["pallet", "Pallet / localização"],
  ] as const;
  const returnRows = [
    ...docs.map(photo => ({ photo, manual: null as WorkspaceData["returns"][number] | null })),
    ...manuais.map(manual => ({ photo: null as WorkspaceData["docs"][number] | null, manual })),
  ].map(row => {
    const d = row.manual ?? data.returns.find(r => r.comprovante_id === row.photo?.id);
    const n = data.notes.find(n => n.id === d?.nota_origem_id);
    const received = data.items.some(i => i.devolucao_id === d?.id && data.moves.some(m => m.item_id === i.id && m.tipo === "entrada"));
    const values: Record<string, string> = {
      controle: d ? `D${d.controle} / ${d.numero_nf || (row.manual ? `Sem NF — identificador interno D${d.controle}` : "Pendente")}` : "Pendente de análise",
      origem: n?.numero ?? (row.manual?.numero_origem || "Origem não vinculada"),
      fornecedor: supplierName(n?.fornecedor ?? row.manual?.fornecedor, n?.cnpj_emissor) || "—",
      cliente: n?.cliente ?? (row.manual?.cliente || "—"),
      motorista: row.manual ? motoristaNome(d?.motorista_id ?? null) : row.photo?.origem_envio === "escritorio" ? "Escritório (portal mobile)" : `${row.photo?.motoristas?.nome ?? "—"} / #${row.photo?.cargas?.numero ?? "—"}`,
      data: row.manual ? d?.data_recebimento || d?.data_documento || fmtDateTime(d?.created_at) : d?.data_documento || fmtDateTime(row.photo?.capturado_em),
      documental: d?.documental ?? "pendente",
      prestacao: d?.prestacao === "enviada" ? `Enviada • ${fmtDateTime(d.enviada_em)}` : "Pendente de envio",
      recebimento: `${received ? "Recebimento registrado" : "Sem confirmação física"} / ${d?.prestacao === "enviada" ? "No controle de estoque" : "Pendente"}`,
    };
    return { ...row, values };
  });
  const stockRows = stockItems.map(item => {
    const d = data.returns.find(r => r.id === item.devolucao_id);
    const n = data.notes.find(n => n.id === d?.nota_origem_id);
    const b = returnBalance(data.moves.filter(m => m.item_id === item.id), data.reservations.filter(r => r.item_id === item.id));
    const values: Record<string, string> = {
      nf: `${d?.numero_nf || `D${d?.controle}`} / ${n?.numero ?? d?.numero_origem ?? ""}`,
      fornecedor: supplierName(n?.fornecedor ?? d?.fornecedor, n?.cnpj_emissor), cliente: n?.cliente ?? d?.cliente ?? "—",
      produto: `${item.codigo} · ${item.descricao}`, unidade: item.unidade, classificacao: RETURN_REASONS[item.motivo] ?? item.motivo,
      lote: `${item.lote || "—"} / ${item.validade || "—"}`, controle: item.retorno_fisico ? "Físico" : "Só controle",
      recebida: fmtNum(b.received, 3), retirada: fmtNum(b.withdrawn, 3), reservada: fmtNum(b.reserved, 3), disponivel: item.retorno_fisico ? fmtNum(b.available, 3) : "Sem retorno físico",
      pallet: data.allocations.filter(a => a.item_id === item.id).map(a => { const pal = data.pallets.find(p => p.id === a.pallet_id); return `${pal?.numero} / ${pal?.localizacao || "—"}`; }).join(" • ") || "Não atribuído",
    };
    return { item, values, balance: b };
  });
  const columns = stock ? stockColumns : returnColumns;
  const get = Object.fromEntries(columns.map(([key]) => [key, (r: { values: Record<string, string> }) => r.values[key] ?? ""]));
  const visibleReturns = sortRows(applyColumnFilters(returnRows, cf, get), sort, get);
  const stockNumeric: Record<string, (r: typeof stockRows[number]) => number> = {
    recebida: r => r.balance.received, retirada: r => r.balance.withdrawn, reservada: r => r.balance.reserved, disponivel: r => r.balance.available,
  };
  const visibleStock = sortRows(applyColumnFilters(stockRows, cf, get), sort, get, stockNumeric);
  const baseRows: { values: Record<string, string> }[] = stock ? stockRows : returnRows;
  const headers = columns.map(([key, label]) => <FilterTh key={key} label={label} colKey={key} options={() => cascadeOptions(baseRows, cf, get, key)} filters={cf} setFilters={setCf} sort={sort} setSort={setSort} />);
  return <div><PageHeader title={stock ? "Estoque de Devoluções" : "Notas de Devolução"} actions={<Button variant="outline" asChild><Link to={stock ? "/notas-devolucao" : "/estoque-devolucoes"}>{stock ? "Notas de Devolução" : "Estoque de Devoluções"}</Link></Button>} />
    <div className="flex flex-wrap gap-2 mb-4">{(hasActiveFilters(cf) || sort) && <Button size="sm" variant="ghost" onClick={() => { setCf({}); setSort(null); }}><X className="mr-1 h-4 w-4" />Limpar filtros</Button>}<Input aria-label="Pesquisar devoluções" className="max-w-md" placeholder="NF, fornecedor, cliente, produto ou lote" value={search} onChange={e => setSearch(e.target.value)} />{stock && <><WriteOffButton data={data} picked={picked} done={() => setPicked([])} /><PickupReceiptButton data={data} picked={picked} />
      <select aria-label="Classificação" className="border rounded-md bg-background px-3" value={classF} onChange={e => setClassF(e.target.value)}><option value="todas">Todas as classificações</option>{Object.entries(RETURN_REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <select aria-label="Fornecedor" className="border rounded-md bg-background px-3" value={fornF} onChange={e => setFornF(e.target.value)}><option value="todos">Todos os fornecedores</option>{fornecedoresEstoque.map(f => <option key={f} value={f}>{supplierName(f)}</option>)}</select></>}{!stock && <Button onClick={() => setNovo(true)}><Plus className="mr-1 h-4 w-4" />NOVA DEVOLUÇÃO</Button>}{!stock && <select aria-label="Situação documental" className="border rounded-md bg-background px-3" value={filter} onChange={e => setFilter(e.target.value)}><option value="todos">Todas as situações</option><option value="pendente">Pendente</option><option value="tratada">Tratada</option></select>}</div>
    {stock && <div className="flex gap-2 mb-3">{([["estoque", "Estoque atual"], ["saidas", "Histórico de saídas"], ["comprovantes", "Comprovantes"]] as const).map(([k, l]) => <Button key={k} size="sm" variant={aba === k ? "default" : "outline"} onClick={() => setAba(k)}>{l}</Button>)}</div>}
    {stock && aba === "saidas" && <ExitsHistory data={data} search={search} />}
    {stock && aba === "comprovantes" && <CollectionsTab />}
    {(!stock || aba === "estoque") && <div className="overflow-auto"><table className="table-erp min-w-max"><thead><tr>{stock && <th/>}{headers}<th/></tr></thead><tbody>
    {!stock && visibleReturns.map(row => { if (row.photo) { const p = row.photo; const d = data.returns.find(r => r.comprovante_id === p.id); const n = data.notes.find(n => n.id === d?.nota_origem_id); const items = data.items.filter(i => i.devolucao_id === d?.id); const received = items.some(i => data.moves.some(m => m.item_id === i.id && m.tipo === "entrada")); return <tr key={p.id}><td>{d ? `D${d.controle} / ${d.numero_nf || "Pendente"}` : "Pendente de análise"}</td><td>{n?.numero ?? "Origem não vinculada"}</td><td>{supplierName(n?.fornecedor, n?.cnpj_emissor) || "—"}</td><td>{n?.cliente ?? "—"}</td><td>{p.origem_envio === "escritorio" ? "Escritório (portal mobile)" : `${p.motoristas?.nome ?? "—"} / #${p.cargas?.numero ?? "—"}`}</td><td>{d?.data_documento || fmtDateTime(p.capturado_em)}</td><td>{d?.documental ?? "pendente"}</td><td>{d?.prestacao === "enviada" ? `Enviada • ${fmtDateTime(d.enviada_em)}` : "Pendente de envio"}</td><td>{received ? "Recebimento registrado" : "Sem confirmação física"} / {d?.prestacao === "enviada" ? "No controle de estoque" : "Pendente"}</td><td><Button size="sm" variant={d?.documental === "tratada" ? "outline" : "default"} onClick={() => setSelected(p)}>{d?.documental === "tratada" ? "Editar tratamento" : "Tratar"}</Button></td></tr>; } if (row.manual) { const d = row.manual; const n = data.notes.find(n => n.id === d.nota_origem_id); const items = data.items.filter(i => i.devolucao_id === d.id); const received = items.some(i => data.moves.some(m => m.item_id === i.id && m.tipo === "entrada")); return <tr key={d.id}><td>D{d.controle} / {d.numero_nf || <span className="text-warning-tint-foreground">Sem NF — identificador interno D{d.controle}</span>}</td><td>{n?.numero ?? (d.numero_origem || "Origem não vinculada")}</td><td>{supplierName(n?.fornecedor ?? d.fornecedor, n?.cnpj_emissor)}</td><td>{n?.cliente ?? (d.cliente || "—")}</td><td>{motoristaNome(d.motorista_id)} <span className="text-[10px] text-muted-foreground block">Cadastro manual pelo escritório</span></td><td>{d.data_recebimento || d.data_documento || fmtDateTime(d.created_at)}</td><td>{d.documental}{d.nota_origem_id && <div><ReturnWeightButton devolucao={d} /></div>}</td><td>{d.prestacao === "enviada" ? `Enviada • ${fmtDateTime(d.enviada_em)}` : "Pendente de envio"}</td><td>{received ? "Recebimento registrado" : "Sem confirmação física"} / {d.prestacao === "enviada" ? "No controle de estoque" : "Pendente"}</td><td><Button size="sm" variant="outline" onClick={() => setSelected({ id: `manual:${d.id}`, manual: d })}>Abrir</Button></td></tr>; } return null; })}
    {stock && visibleStock.map(({ item: i }) => { const d = data.returns.find(r => r.id === i.devolucao_id); const n = data.notes.find(n => n.id === d?.nota_origem_id); const p = data.docs.find(p => p.id === d?.comprovante_id) ?? (d ? { id: `manual:${d.id}`, manual: d } : null); const b = returnBalance(data.moves.filter(m => m.item_id === i.id), data.reservations.filter(r => r.item_id === i.id)); return <tr key={i.id}><td><Checkbox aria-label="Selecionar para coleta" checked={picked.includes(i.id)} disabled={!i.retorno_fisico || b.available <= 0} onCheckedChange={v => setPicked(p => v === true ? [...p, i.id] : p.filter(x => x !== i.id))} /></td><td>{d?.numero_nf || `D${d?.controle}`} / {n ? <NotaLink id={n.id} numero={n.numero} /> : d?.numero_origem}</td><td>{supplierName(n?.fornecedor ?? d?.fornecedor, n?.cnpj_emissor)}</td><td>{n?.cliente ?? d?.cliente ?? "—"}</td><td>{i.codigo} · {i.descricao}</td><td>{i.unidade}</td><td>{RETURN_REASONS[i.motivo] ?? i.motivo}</td><td>{i.lote || "—"} / {i.validade || "—"}</td><td>{i.retorno_fisico ? "Físico" : <span className="text-muted-foreground">Só controle</span>}</td><td>{fmtNum(b.received, 3)}</td><td>{fmtNum(b.withdrawn, 3)}</td><td>{fmtNum(b.reserved, 3)}</td><td>{i.retorno_fisico ? fmtNum(b.available, 3) : "Sem retorno físico"}</td><td>{data.allocations.filter(a => a.item_id === i.id).map(a => { const pal = data.pallets.find(p => p.id === a.pallet_id); return `${pal?.numero} / ${pal?.localizacao || "—"}`; }).join(" • ") || "Não atribuído"}</td><td><Button size="sm" variant="outline" onClick={() => setSelected(p)}>Movimentações</Button></td></tr>; })}

    {(stock ? !visibleStock.length : !visibleReturns.length) && <tr><td colSpan={stock ? 15 : 10}>Nenhuma devolução neste filtro.</td></tr>}</tbody></table></div>}
    {selected && <ReturnReview key={selected.id} photo={selected} data={data} close={() => setSelected(null)} />}
    {novo && <NovaDevolucao data={data} close={() => setNovo(false)} />}
  </div>;
}
function ReturnReview({ photo, data, close }: { photo: any; data: WorkspaceData; close: () => void }) {
  const qc = useQueryClient();
  const supplierName = useSupplierNames();
  const manual = photo.manual ? data.returns.find(r => r.id === photo.manual.id) ?? photo.manual : null;
  const d = manual ?? data.returns.find(r => r.comprovante_id === photo.id);
  const [noteId, setNoteId] = useState(d?.nota_origem_id ?? "");
  const [number, setNumber] = useState(d?.numero_nf ?? "");
  const [date, setDate] = useState(d?.data_documento ?? "");
  const [obs, setObs] = useState(d?.observacoes ?? "");
  const [search, setSearch] = useState("");
  const blank = (i: any) => ({ item_numero: i.numero, codigo: i.codigo, descricao: i.descricao, quantidade_original: i.quantidade, unidade_original: i.unidade, quantidade: 0, unidade: i.unidade, motivo: "avaria", lote: "", validade: "", observacoes: "", retorno_fisico: true });
  const split = (index: number) => setLines(old => { const l = old[index]; if (!l) return old; const next = [...old]; next.splice(index + 1, 0, { ...l, quantidade: 0, lote: "", validade: "", observacoes: "" }); return next; });
  const build = (id: string) => { const n = data.notes.find(x => x.id === id); const saved = id === d?.nota_origem_id ? data.items.filter(i => i.devolucao_id === d?.id) : []; return fiscalItems(n?.itens_xml).flatMap(p => { const ss = saved.filter(i => i.item_numero === p.numero); return ss.length ? ss.map(s => ({ ...blank(p), quantidade: Number(s.quantidade), unidade: s.unidade, motivo: s.motivo, lote: s.lote, validade: s.validade ?? "", observacoes: s.observacoes, retorno_fisico: s.retorno_fisico })) : [blank(p)]; }); };
  const [lines, setLines] = useState<any[]>(() => build(d?.nota_origem_id ?? ""));
  const [busy, setBusy] = useState(false);
  const [movement, setMovement] = useState<any>(null);
  const [format, setFormat] = useState<"a4" | "a5" | "label">("a5");
  const [palletCount, setPalletCount] = useState(1);
  const [palletLocal, setPalletLocal] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const origin = data.notes.find(n => n.id === noteId);
  const products = fiscalItems(origin?.itens_xml);
  const active = data.items.filter(i => i.devolucao_id === d?.id);
  const locked = !!manual || active.some(i => data.moves.some(m => m.item_id === i.id && m.tipo === "saida") || data.reservations.some(r => r.item_id === i.id && r.status === "ativa"));
  const author = (id: string) => data.profiles.find(p => p.id === id)?.nome ?? id;
  const refresh = async () => { await qc.invalidateQueries({ queryKey: returnsOptions.queryKey }); };
  const run = async (fn: () => PromiseLike<any>, after?: () => void) => { setBusy(true); try { const r = await fn(); if (r.error) throw r.error; await refresh(); toast.success("Registro salvo"); after?.(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); } };
  const save = (state: string) => run(() => supabase.rpc("tratar_devolucao", { _documento: photo.id, _dados: { numero_nf: number, nota_origem_id: noteId, data_documento: date, observacoes: obs, documental: state, versao: d?.versao ?? 0, itens: lines.filter(i => Number(i.quantidade) > 0).map(i => ({ item_numero: i.item_numero, quantidade: Number(i.quantidade), unidade: i.unidade, motivo: i.motivo, lote: i.lote, validade: i.validade || "", observacoes: i.observacoes, retorno_fisico: i.retorno_fisico })) } }), state === "tratada" ? close : undefined);
  const update = (index: number, patch: any) => setLines(old => old.map((l, j) => j === index ? { ...l, ...patch } : l));
  return <Dialog open onOpenChange={close}><DialogContent className="max-w-6xl max-h-[92vh] overflow-auto"><DialogHeader><DialogTitle>Devolução {d ? `D${d.controle}` : "— análise documental"}</DialogTitle></DialogHeader>
    {manual && <p className="text-sm"><b>Cadastro manual pelo escritório</b> • {supplierName(manual.fornecedor)} • {manual.cliente || "cliente não informado"} • NF devolução {manual.numero_nf || `pendente (identificador interno D${manual.controle})`} • NF origem {origin?.numero ?? (manual.numero_origem || "não vinculada")} • recebida em {manual.data_recebimento || "—"}</p>}
    {(!manual || manual.anexo_path) && <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => run(async () => { const r = await supabase.storage.from("comprovantes").createSignedUrl(manual?.anexo_path ?? photo.storage_path, 600); if (r.data) setImage(r.data.signedUrl); return r; })}><Eye className="mr-2 h-4 w-4" />Ver documento</Button></div>}
    {image && <img src={image} alt="Nota de devolução fotografada" className="w-full max-h-96 object-contain" />}
    {!manual && (photo.paginas_extras ?? []).length > 0 && <div className="flex flex-wrap gap-2">{(photo.paginas_extras as string[]).map((path, i) => <Button key={path} size="sm" variant="outline" onClick={async () => { const r = await supabase.storage.from("comprovantes").createSignedUrl(path, 600); if (r.data) setImage(r.data.signedUrl); else toast.error("Página não encontrada"); }}>Página {i + 2}</Button>)}</div>}
    {!manual && photo.observacoes_documento && <p className="text-sm text-muted-foreground">Observação do envio: {photo.observacoes_documento}</p>}
    {!manual && <><div className="grid sm:grid-cols-3 gap-3"><div><Label>NF de devolução</Label><Input aria-label="NF de devolução" value={number} disabled={locked} onChange={e => setNumber(e.target.value)} /></div><div><Label>Data do documento</Label><Input aria-label="Data do documento" type="date" value={date} disabled={locked} onChange={e => setDate(e.target.value)} /></div><div><Label>Pesquisar NF de origem</Label><Input aria-label="Pesquisar NF de origem" placeholder="Número, chave, fornecedor ou cliente" value={search} disabled={locked} onChange={e => setSearch(e.target.value)} /></div></div>
    <div><Label>NF de origem</Label><select aria-label="NF de origem" value={noteId} disabled={locked} className="w-full border rounded-md bg-background h-10" onChange={e => { setNoteId(e.target.value); setLines(build(e.target.value)); }}><option value="">Origem não localizada — análise manual</option>{data.notes.filter(n => n.id === noteId || `${n.numero} ${n.chave_nfe} ${n.fornecedor} ${supplierName(n.fornecedor, n.cnpj_emissor)} ${n.cliente}`.toLowerCase().includes(search.toLowerCase())).map(n => <option key={n.id} value={n.id}>NF {n.numero} · {supplierName(n.fornecedor, n.cnpj_emissor)} · {n.cliente}</option>)}</select></div>
    {origin && <p className="font-semibold">{supplierName(origin.fornecedor, origin.cnpj_emissor)} · {origin.cliente} · NF {origin.numero}</p>}
    {!products.length && <p className="text-destructive-ink">{origin ? "Esta nota não possui produtos armazenados. Recupere-os com o XML original no recebimento." : "NF de origem não localizada. Nenhum produto será inventado."}</p>}
    {locked && <p className="text-destructive-ink">Produtos já com reserva ou retirada — tratamento preservado.</p>}
    {lines.length > 0 && <div className="overflow-auto"><table className="table-erp min-w-max"><thead><tr><th>Produto</th><th>Qtd NF</th><th>Qtd devolvida</th><th>Unid.</th><th>Motivo</th><th>Lote</th><th>Validade</th><th>Volta p/ estoque</th><th /></tr></thead><tbody>{lines.map((i, index) => <tr key={index} className={Number(i.quantidade) > 0 ? "bg-accent/40" : ""}><td>{i.codigo} · {i.descricao}</td><td>{fmtNum(i.quantidade_original, 3)} {i.unidade_original}</td><td><Input aria-label={`Quantidade ${index + 1}`} className="w-24" type="number" min="0" max={i.quantidade_original} step="0.001" value={i.quantidade || ""} placeholder="0" disabled={locked} onChange={e => update(index, { quantidade: Number(e.target.value) })} />{overInvoiced(lines).includes(i.item_numero) && Number(i.quantidade) > 0 && <span className="text-destructive-ink text-xs block">Soma acima da NF</span>}</td><td><Input aria-label={`Unidade ${index + 1}`} className="w-16" value={i.unidade} disabled={locked} onChange={e => update(index, { unidade: e.target.value })} /></td><td><select aria-label={`Motivo ${index + 1}`} value={i.motivo} disabled={locked} className="h-9 border bg-background rounded-md" onChange={e => update(index, { motivo: e.target.value, ...(e.target.value === "falta" ? { retorno_fisico: false } : {}) })}>{Object.entries(RETURN_CLASSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}{!RETURN_CLASSES[i.motivo] && <option value={i.motivo}>{RETURN_REASONS[i.motivo] ?? i.motivo}</option>}</select></td><td><Input aria-label={`Lote ${index + 1}`} className="w-28" value={i.lote} disabled={locked} onChange={e => update(index, { lote: e.target.value })} /></td><td><Input aria-label={`Validade ${index + 1}`} type="date" value={i.validade ?? ""} disabled={locked} onChange={e => update(index, { validade: e.target.value })} /></td><td><Checkbox aria-label={`Retorno físico ${index + 1}`} checked={i.retorno_fisico} disabled={locked || i.motivo === "falta"} onCheckedChange={v => update(index, { retorno_fisico: v === true })} /></td><td>{!locked && <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => split(index)}>Dividir lote/classificação</Button>}</td></tr>)}</tbody></table></div>}
    <div><Label>Observações da devolução</Label><Input value={obs} disabled={locked} onChange={e => setObs(e.target.value)} /></div>
    </>}
    {!locked && <div className="flex gap-2"><Button variant="outline" disabled={busy} onClick={() => save("pendente")}>Salvar rascunho</Button><Button disabled={busy || !noteId || !number || !lines.some(l => Number(l.quantidade) > 0) || overInvoiced(lines.filter(l => Number(l.quantidade) > 0)).length > 0} onClick={() => save("tratada")}>{d?.documental === "tratada" ? "Salvar alterações" : "Concluir tratamento"}</Button></div>}
    {d?.documental === "tratada" && <><h3 className="font-bold text-base border-t pt-4">Recebimento, pallets e prestação de contas</h3><Button disabled={busy || d.prestacao === "enviada"} onClick={() => run(() => supabase.rpc("prestar_contas_devolucao", { _id: d.id }))}>{d.prestacao === "enviada" ? "Enviada ao fornecedor" : "Marcar enviada ao fornecedor"}</Button>
      <div className="overflow-auto"><table className="table-erp min-w-max"><thead><tr><th>Produto</th><th>Recebida</th><th>Retirada</th><th>Reservada</th><th>Disponível</th><th/></tr></thead><tbody>{data.items.filter(i => i.devolucao_id === d.id).map(i => { const b = returnBalance(data.moves.filter(m => m.item_id === i.id), data.reservations.filter(r => r.item_id === i.id)); return <tr key={i.id}><td>{i.codigo} · {i.descricao} · {i.lote || "Sem lote"}</td><td>{fmtNum(b.received, 3)} {i.unidade}</td><td>{fmtNum(b.withdrawn, 3)}</td><td>{fmtNum(b.reserved, 3)}</td><td>{fmtNum(b.available, 3)}</td><td>{i.retorno_fisico ? <DropdownMenu><DropdownMenuTrigger asChild><Button size="sm" variant="outline" disabled={busy}>Ações</Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem disabled={b.received > 0} onSelect={() => setMovement({ item: i, type: "entrada" })}>Receber fisicamente</DropdownMenuItem><DropdownMenuItem disabled={b.available <= 0 || d.prestacao !== "enviada"} onSelect={() => setMovement({ item: i, type: "saida" })}>Registrar retirada</DropdownMenuItem><DropdownMenuItem disabled={b.available <= 0 || d.prestacao !== "enviada"} onSelect={() => setMovement({ item: i, type: "reserva" })}>Reservar</DropdownMenuItem></DropdownMenuContent></DropdownMenu> : "Sem retorno físico — sem estoque"}</td></tr>; })}</tbody></table></div>
      <div className="flex flex-wrap gap-2 items-center"><Label>Formato da etiqueta</Label><select aria-label="Formato da etiqueta" className="border rounded bg-background h-9" value={format} onChange={e => setFormat(e.target.value as typeof format)}><option value="a4">A4</option><option value="a5">A5</option><option value="label">100 × 150 mm</option></select></div>
      <div className="border rounded-md p-3 flex flex-wrap gap-3 items-end"><div className="w-full font-bold">Etiquetas de pallet da devolução (todos os produtos)</div><div><Label>Quantidade de pallets</Label><Input aria-label="Quantidade de pallets" className="w-28" type="number" min="1" max="50" value={palletCount} onChange={e => setPalletCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} /></div><div><Label>Localização (opcional)</Label><Input aria-label="Localização dos pallets" className="w-56" placeholder="Rua A - Posição 04" value={palletLocal} onChange={e => setPalletLocal(e.target.value)} /></div><Button onClick={async () => { const its = data.items.filter(i => i.devolucao_id === d.id && Number(i.quantidade) > 0); if (!its.length) { toast.error("Nenhum produto devolvido"); return; } const rows = its.map(i => [i.codigo, i.descricao, String(i.quantidade), i.unidade, RETURN_REASONS[i.motivo] ?? i.motivo, i.lote, i.validade ?? "", i.observacoes]); const received = data.moves.filter(m => m.tipo === "entrada" && its.some(i => i.id === m.item_id)).at(0)?.data_movimento; const blob = await returnPalletPdf({ pallet: "", controle: `D${d.controle}`, nfDevolucao: d.numero_nf, nfOrigem: origin?.numero ?? manual?.numero_origem ?? "", fornecedor: supplierName(origin?.fornecedor ?? manual?.fornecedor, origin?.cnpj_emissor), cliente: origin?.cliente ?? manual?.cliente ?? "", motorista: photo.motoristas?.nome ?? data.motoristas.find((m: any) => m.id === manual?.motorista_id)?.nome ?? "", recebimento: fmtDateTime(received), local: palletLocal }, rows, format, palletCount); downloadBlob(blob, `etiquetas-D${d.controle}.pdf`); }}><Printer className="mr-1 h-4 w-4" />Imprimir etiquetas</Button>
        {(() => { const its = data.items.filter(i => i.devolucao_id === d.id); const pals = data.pallets.filter((p: any) => p.devolucao_id === d.id).sort((a: any, b: any) => a.numero - b.numero); const pages = pals.map((p: any, idx: number) => ({ pallet: `${String(idx + 1).padStart(2, "0")}/${String(pals.length).padStart(2, "0")}`, rows: data.allocations.filter((a: any) => a.pallet_id === p.id).map((a: any) => { const i = its.find(x => x.id === a.item_id); return [i?.codigo ?? "", i?.descricao ?? "", String(a.quantidade), i?.unidade ?? "", RETURN_REASONS[i?.motivo ?? ""] ?? i?.motivo ?? "", i?.lote ?? "", i?.validade ?? "", ""]; }) })).filter((pg: any) => pg.rows.length);
          return <Button variant="outline" disabled={!pages.length} title={pages.length ? "Uma etiqueta por pallet, com os produtos distribuídos" : "Distribua os produtos nos pallets em Movimentações › Atribuir ao pallet"} onClick={async () => { const received = data.moves.filter(m => m.tipo === "entrada" && its.some(i => i.id === m.item_id)).at(0)?.data_movimento; const blob = await returnPalletPdf({ pallet: "", controle: `D${d.controle}`, nfDevolucao: d.numero_nf, nfOrigem: origin?.numero ?? manual?.numero_origem ?? "", fornecedor: supplierName(origin?.fornecedor ?? manual?.fornecedor, origin?.cnpj_emissor), cliente: origin?.cliente ?? manual?.cliente ?? "", motorista: photo.motoristas?.nome ?? data.motoristas.find((m: any) => m.id === manual?.motorista_id)?.nome ?? "", recebimento: fmtDateTime(received), local: palletLocal }, [], format, 1, pages); downloadBlob(blob, `etiquetas-pallets-D${d.controle}.pdf`); }}><Printer className="mr-1 h-4 w-4" />Gerar etiquetas por pallet ({pages.length})</Button>; })()}</div>
      <h3 className="font-bold border-t pt-4">Histórico de movimentações</h3><div className="overflow-auto"><table className="table-erp"><thead><tr><th>Data</th><th>Produto / lote</th><th>Tipo</th><th>Qtd / unidade</th><th>Motivo</th><th>Quem retirou</th><th>Registrado por</th><th>Observações</th></tr></thead><tbody>{data.moves.filter(m => data.items.some(i => i.id === m.item_id && i.devolucao_id === d.id)).map(m => { const i = data.items.find(i => i.id === m.item_id); return <tr key={m.id}><td>{fmtDateTime(m.data_movimento)}</td><td>{i?.codigo} / {i?.lote}</td><td>{m.tipo}</td><td>{fmtNum(m.quantidade, 3)} {m.unidade}</td><td>{m.motivo}</td><td>{m.retirado_por || "—"}</td><td>{author(m.registrado_por)}</td><td>{m.observacoes}</td></tr>; })}</tbody></table></div>
      {data.reservations.filter(r => data.items.some(i => i.id === r.item_id && i.devolucao_id === d.id)).map(r => <div key={r.id} className="flex flex-wrap gap-2 items-center"><span>Reserva {r.quantidade} · {r.status} · {fmtDateTime(r.created_at)} · {author(r.registrado_por)}</span>{r.status === "ativa" && <><Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => supabase.rpc("liberar_reserva_devolucao", { _id: r.id }))}>Liberar reserva</Button><Button size="sm" disabled={busy} onClick={() => setMovement({ item: data.items.find(i => i.id === r.item_id), type: "saida", reservation: r })}>Confirmar retirada reservada</Button></>}</div>)}
    </>}
    {movement && <MovementForm key={`${movement.item.id}-${movement.type}`} movement={movement} data={data} close={() => setMovement(null)} refresh={refresh} />}
  </DialogContent></Dialog>;
}
function MovementForm({ movement, data, close, refresh }: { movement: any; data: WorkspaceData; close: () => void; refresh: () => Promise<void> }) {
  const { item, type, reservation } = movement;
  const [quantity, setQuantity] = useState(String(reservation?.quantidade ?? ""));
  const [pallet, setPallet] = useState(reservation?.pallet_id ?? "");
  const [palletNumber, setPalletNumber] = useState("1");
  const [location, setLocation] = useState("");
  const [person, setPerson] = useState("");
  const [reason, setReason] = useState("");
  const [obs, setObs] = useState("");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [operation] = useState(() => crypto.randomUUID());
  return <Dialog open onOpenChange={close}><DialogContent><DialogHeader><DialogTitle>{({ entrada: "Confirmar recebimento físico", saida: "Registrar retirada física", pallet: "Atribuir conteúdo ao pallet", reserva: "Reservar mercadoria" } as Record<string, string>)[type]}</DialogTitle></DialogHeader><p>{item.codigo} · {item.descricao} · {item.unidade} · Lote {item.lote || "—"}</p>
    <div><Label>Quantidade</Label><Input aria-label="Quantidade da movimentação" disabled={!!reservation} type="number" min="0" step="0.001" value={quantity} onChange={e => setQuantity(e.target.value)} /></div>
    {type === "pallet" ? <><div><Label>Número do pallet</Label><Input aria-label="Número do pallet" type="number" min="1" value={palletNumber} onChange={e => setPalletNumber(e.target.value)} /></div><div><Label>Localização</Label><Input aria-label="Localização" value={location} onChange={e => setLocation(e.target.value)} /></div></> : type !== "entrada" && <div><Label>Pallet</Label><select aria-label="Pallet da movimentação" className="w-full h-10 border rounded-md bg-background" disabled={!!reservation} value={pallet} onChange={e => setPallet(e.target.value)}><option value="">Sem pallet atribuído</option>{data.pallets.filter(p => data.allocations.some(a => a.pallet_id === p.id && a.item_id === item.id)).map(p => <option key={p.id} value={p.id}>Pallet {p.numero} · {p.localizacao}</option>)}</select></div>}
    {type !== "pallet" && <><div><Label>Motivo</Label><Input aria-label="Motivo da movimentação" value={reason} onChange={e => setReason(e.target.value)} /></div>{type === "saida" && <div><Label>Quem retirou / recebeu</Label><Input aria-label="Quem retirou" value={person} onChange={e => setPerson(e.target.value)} /></div>}<div><Label>Data e horário (opcional)</Label><Input aria-label="Data da movimentação" type="datetime-local" value={date} onChange={e => setDate(e.target.value)} /></div><div><Label>Observações</Label><Input aria-label="Observações da movimentação" value={obs} onChange={e => setObs(e.target.value)} /></div></>}
    <Button disabled={busy || !(Number(quantity) > 0) || type === "saida" && (!person.trim() || !reason.trim())} onClick={async () => { setBusy(true); try { const fields = { pallet_id: pallet, reserva_id: reservation?.id ?? "", motivo: reason, retirado_por: person, observacoes: obs, data_movimento: date ? new Date(date).toISOString() : "" }; const r = type === "pallet" ? await supabase.rpc("alocar_devolucao", { _item: item.id, _numero: Number(palletNumber), _quantidade: Number(quantity), _local: location }) : type === "reserva" ? await supabase.rpc("reservar_devolucao", { _id: operation, _item: item.id, _quantidade: Number(quantity), _dados: fields }) : await supabase.rpc("movimentar_devolucao", { _operacao: operation, _item: item.id, _tipo: type, _quantidade: Number(quantity), _dados: fields }); if (r.error) throw r.error; await refresh(); toast.success("Movimentação registrada"); close(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); } }}>Confirmar</Button>
  </DialogContent></Dialog>;
}

const blankItem = () => ({ codigo: "", descricao: "", quantidade: "", unidade: "CX", motivo: "avaria", lote: "", validade: "", observacoes: "", retorno_fisico: true, item_numero: "" });
/** Manual return entry; `initial` pre-links the origin note when opened from another module (e.g. a Rancheiro romaneio). */
export function NovaDevolucao({ data, close, initial }: { data: WorkspaceData; close: () => void; initial?: { fornecedor?: string; cliente?: string; nota_origem_id?: string } }) {
  const qc = useQueryClient();
  const supplierName = useSupplierNames();
  const { user } = useAuth();
  const [f, setF] = useState({ fornecedor: "", cliente: "", numero_nf: "", numero_origem: "", nota_origem_id: "", motorista_id: "", data_recebimento: "", observacoes: "" , ...initial });
  const [items, setItems] = useState<any[]>([blankItem()]);
  const [file, setFile] = useState<File | null>(null);
  const [busca, setBusca] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setF({ ...f, [k]: v });
  const origem = data.notes.find(n => n.id === f.nota_origem_id);
  const xmlItems = fiscalItems(origem?.itens_xml);
  const upd = (i: number, patch: any) => setItems(items.map((x, j) => j === i ? { ...x, ...patch } : x));
  const dupNf = f.numero_nf.trim() && data.returns.some(r => r.numero_nf === f.numero_nf.trim());
  async function salvar() {
    setBusy(true);
    try {
      let anexo = "";
      if (file) { anexo = `escritorio/${user?.id}/devolucao-${crypto.randomUUID()}.${file.name.split(".").pop() || "jpg"}`; const up = await supabase.storage.from("comprovantes").upload(anexo, file, { contentType: file.type }); if (up.error) throw up.error; }
      const r = await supabase.rpc("criar_devolucao_manual", { _dados: { ...f, anexo_path: anexo, itens: items.filter(i => i.descricao.trim() || Number(i.quantidade) > 0).map(i => ({ ...i, quantidade: Number(String(i.quantidade).replace(",", ".")) })) } as any });
      if (r.error) throw r.error;
      toast.success("Devolução criada — o estoque só entra após o recebimento físico");
      await qc.invalidateQueries({ queryKey: returnsOptions.queryKey }); close();
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  }
  const clientes = [...new Set(data.notes.map((n: any) => n.cliente).filter(Boolean))].slice(0, 500);
  return <Dialog open onOpenChange={(o) => !o && !busy && close()}><DialogContent className="max-w-6xl max-h-[92vh] overflow-auto" onInteractOutside={(e) => e.preventDefault()}>
    <DialogHeader><DialogTitle>Nova devolução (cadastro manual pelo escritório)</DialogTitle></DialogHeader>
    <div className="grid sm:grid-cols-4 gap-3">
      <div><Label>Fornecedor *</Label><Input list="dev-forn" value={supplierName(f.fornecedor)} onChange={e => { const matches = data.fornecedores.filter((x: any) => supplierName(x.nome) === e.target.value); set("fornecedor", matches.length === 1 ? matches[0].nome : e.target.value); }} /><datalist id="dev-forn">{data.fornecedores.map((x: any) => <option key={x.id} value={supplierName(x.nome)} />)}</datalist></div>
      <div><Label>Cliente</Label><Input list="dev-cli" value={f.cliente} onChange={e => set("cliente", e.target.value)} /><datalist id="dev-cli">{clientes.map(c => <option key={c} value={c} />)}</datalist></div>
      <div><Label>NF de devolução</Label><Input value={f.numero_nf} placeholder="Vazio = identificador interno" onChange={e => set("numero_nf", e.target.value)} />{dupNf && <span className="text-xs text-destructive-ink">Já existe devolução com esta NF</span>}</div>
      <div><Label>Data de recebimento</Label><Input type="date" value={f.data_recebimento} onChange={e => set("data_recebimento", e.target.value)} /></div>
      <div><Label>Motorista</Label><select className="h-10 w-full rounded-md border bg-background px-2" value={f.motorista_id} onChange={e => set("motorista_id", e.target.value)}><option value="">Não se aplica</option>{data.motoristas.map((m: any) => <option key={m.id} value={m.id}>{m.nome}</option>)}</select></div>
      <div><Label>Pesquisar NF de origem</Label><Input value={busca} placeholder="Número, fornecedor ou cliente" onChange={e => setBusca(e.target.value)} /></div>
      <div><Label>NF de origem cadastrada</Label><select className="h-10 w-full rounded-md border bg-background px-2" value={f.nota_origem_id} onChange={e => set("nota_origem_id", e.target.value)}><option value="">Não vinculada</option>{data.notes.filter((n: any) => n.id === f.nota_origem_id || (busca.trim() && `${n.numero} ${n.fornecedor} ${supplierName(n.fornecedor, n.cnpj_emissor)} ${n.cliente}`.toLowerCase().includes(busca.toLowerCase()))).slice(0, 100).map((n: any) => <option key={n.id} value={n.id}>NF {n.numero} · {supplierName(n.fornecedor, n.cnpj_emissor)} · {n.cliente}</option>)}</select></div>
      {!f.nota_origem_id && <div><Label>Nº NF de origem (texto)</Label><Input value={f.numero_origem} onChange={e => set("numero_origem", e.target.value)} /></div>}
      <div className="sm:col-span-2"><Label>Observações gerais</Label><Input value={f.observacoes} onChange={e => set("observacoes", e.target.value)} /></div>
      <div className="sm:col-span-2"><Label>Anexo do documento (opcional)</Label><Input type="file" accept="image/*,application/pdf" onChange={e => setFile(e.target.files?.[0] ?? null)} /></div>
    </div>
    <div className="flex flex-wrap items-center gap-2 border-t pt-3"><h3 className="font-bold">PRODUTOS DA DEVOLUÇÃO</h3>
      <Button size="sm" variant="outline" onClick={() => setItems([...items, blankItem()])}><Plus className="mr-1 h-4 w-4" />ADICIONAR PRODUTO</Button>
      {xmlItems.length > 0 && <select aria-label="Adicionar produto do XML" className="h-9 rounded-md border bg-background px-2 text-sm" value="" onChange={e => { const p = xmlItems.find(x => x.numero === e.target.value); if (p) setItems([...items.filter(i => i.descricao.trim()), { ...blankItem(), codigo: p.codigo, descricao: p.descricao, unidade: p.unidade || "UN", item_numero: `X${p.numero}` }]); }}><option value="">+ Produto do XML da NF de origem…</option>{xmlItems.map(p => <option key={p.numero} value={p.numero}>{p.codigo} · {p.descricao} ({p.quantidade} {p.unidade})</option>)}</select>}
    </div>
    <div className="overflow-auto"><table className="table-erp min-w-max"><thead><tr><th>Código</th><th>Descrição *</th><th>Qtd *</th><th>Unid. *</th><th>Motivo *</th><th>Lote</th><th>Validade</th><th>Observação</th><th>Volta p/ estoque</th><th /></tr></thead><tbody>
      {items.map((i, k) => <tr key={k}><td><Input className="w-24" value={i.codigo} onChange={e => upd(k, { codigo: e.target.value })} /></td><td><Input className="w-64" value={i.descricao} onChange={e => upd(k, { descricao: e.target.value })} /></td>
        <td><Input className="w-20" inputMode="decimal" value={i.quantidade} onChange={e => upd(k, { quantidade: e.target.value })} /></td>
        <td><Input className="w-16" list="dev-un" value={i.unidade} onChange={e => upd(k, { unidade: e.target.value.toUpperCase() })} /></td>
        <td><select className="h-9 rounded-md border bg-background" value={i.motivo} onChange={e => upd(k, { motivo: e.target.value, ...(e.target.value === "falta" ? { retorno_fisico: false } : {}) })}>{Object.entries(RETURN_REASONS).map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></td>
        <td><Input className="w-24" value={i.lote} onChange={e => upd(k, { lote: e.target.value })} /></td><td><Input type="date" value={i.validade} onChange={e => upd(k, { validade: e.target.value })} /></td>
        <td><Input className="w-40" value={i.observacoes} onChange={e => upd(k, { observacoes: e.target.value })} /></td>
        <td><Checkbox checked={i.retorno_fisico} disabled={i.motivo === "falta"} onCheckedChange={v => upd(k, { retorno_fisico: v === true })} /></td>
        <td><Button size="icon" variant="ghost" aria-label="Remover produto" onClick={() => setItems(items.filter((_, j) => j !== k))}><Trash2 className="h-4 w-4" /></Button></td></tr>)}
    </tbody></table><datalist id="dev-un"><option value="CX">Caixa</option><option value="FD">Fardo</option><option value="UN">Unidade</option><option value="KG">Quilograma</option></datalist></div>
    <p className="text-xs text-muted-foreground">Salvar não gera saldo no Estoque de Devoluções. O saldo entra quando você confirmar o recebimento físico de cada produto. Faltas nunca geram estoque.</p>
    <div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={close}>Cancelar</Button><Button disabled={busy || !f.fornecedor.trim() || !!dupNf || !items.some(i => i.descricao.trim() && Number(String(i.quantidade).replace(",", ".")) > 0)} onClick={salvar}>SALVAR DEVOLUÇÃO</Button></div>
  </DialogContent></Dialog>;
}

/** Supplier pickup receipt for the selected stock items; printing only, stock is not moved. */
function PickupReceiptButton({ data, picked }: { data: WorkspaceData; picked: string[] }) {
  const supplierName = useSupplierNames();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ fornecedor: "", motorista: "", placa: "", conferente: "", data: new Date().toLocaleDateString("pt-BR"), observacoes: "" });
  const items: PickupItem[] = picked.map(id => {
    const i: any = data.items.find(x => x.id === id); const d: any = data.returns.find(r => r.id === i?.devolucao_id); const n: any = data.notes.find(n => n.id === d?.nota_origem_id);
    const b = returnBalance(data.moves.filter(m => m.item_id === id), data.reservations.filter(r => r.item_id === id));
    return { nfDev: d?.numero_nf ?? "", nfOrig: n?.numero ?? d?.numero_origem ?? "", codigo: i?.codigo ?? "", produto: i?.descricao ?? "", lote: i?.lote ?? "", validade: i?.validade ?? "", classif: RETURN_REASONS[i?.motivo] ?? i?.motivo ?? "", quantidade: b.available, unidade: i?.unidade ?? "" };
  });
  function openDialog() {
    const sups = [...new Set(picked.map(id => { const i = data.items.find(x => x.id === id); const d: any = data.returns.find(r => r.id === i?.devolucao_id); return data.notes.find(n => n.id === d?.nota_origem_id)?.fornecedor ?? d?.fornecedor ?? ""; }).filter(Boolean))];
    setF(v => ({ ...v, fornecedor: sups.map(f => supplierName(f)).join(", ") })); setOpen(true);
  }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF(v => ({ ...v, [k]: e.target.value }));
  return <>
    <Button variant="outline" disabled={!picked.length} onClick={openDialog}><FileText className="mr-2 h-4 w-4" />Comprovante de Coleta ({picked.length})</Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-w-lg"><DialogHeader><DialogTitle>Comprovante de coleta de devoluções</DialogTitle></DialogHeader>
      <div className="grid grid-cols-2 gap-3">
        {([["fornecedor", "Fornecedor"], ["data", "Data"], ["motorista", "Motorista"], ["placa", "Placa"], ["conferente", "Conferente"]] as const).map(([k, l]) => <div key={k}><Label htmlFor={`col-${k}`}>{l}</Label><Input id={`col-${k}`} value={f[k]} onChange={set(k)} /></div>)}
        <div className="col-span-2"><Label htmlFor="col-obs">Observações</Label><Input id="col-obs" value={f.observacoes} onChange={set("observacoes")} /></div>
      </div>
      <p className="text-xs text-muted-foreground">{items.length} item(ns) • Total: {totalsByUnit(items)}. Imprimir não dá baixa no estoque.</p>
      <Button onClick={async () => { const now = new Date(); const coleta = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`; downloadBlob(await pickupReceiptPdf({ coleta, ...f, fornecedor: supplierName(f.fornecedor) }, items, totalsByUnit(items)), `comprovante-coleta-${coleta}.pdf`); setOpen(false); }}><Printer className="mr-2 h-4 w-4" />Gerar comprovante</Button>
    </DialogContent></Dialog>
  </>;
}
