import { useSupplierNames } from "@/hooks/useSupplierNames";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Decimal from "decimal.js";
import { toast } from "sonner";
import { PackageMinus, Paperclip, Printer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { returnsOptions } from "@/lib/returns-data";
import { missingWriteOffField, RETURN_REASONS, returnBalance, WRITE_OFF_FIELDS, WRITE_OFF_LABEL } from "@/lib/returns-rules";
import { pickupReceiptPdf, type PickupItem } from "@/lib/returns-label";
import { totalsByUnit } from "@/lib/load-map";
import { downloadBlob } from "@/lib/occurrence-pdf";
import { fmtDateTime, fmtNum } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type WorkspaceData = Awaited<ReturnType<NonNullable<typeof returnsOptions.queryFn>>>;

function itemInfo(data: WorkspaceData, id: string): PickupItem & { item: any } {
  const i = data.items.find((x: any) => x.id === id);
  const d = data.returns.find((r: any) => r.id === i?.devolucao_id);
  const n = data.notes.find((x: any) => x.id === d?.nota_origem_id);
  return { item: i, nfDev: d?.numero_nf || `D${d?.controle ?? ""}`, nfOrig: n?.numero ?? d?.numero_origem ?? "", codigo: i?.codigo ?? "", produto: i?.descricao ?? "", lote: i?.lote ?? "", validade: i?.validade ?? "", classif: RETURN_REASONS[i?.motivo] ?? i?.motivo ?? "", quantidade: 0, unidade: i?.unidade ?? "" };
}

/** Pallet slices still available for an item (allocation minus exits and active reservations on that pallet). */
function palletSlices(data: WorkspaceData, itemId: string) {
  return data.allocations.filter((a: any) => a.item_id === itemId).map((a: any) => {
    const out = data.moves.filter((m: any) => m.item_id === itemId && m.pallet_id === a.pallet_id && m.tipo === "saida").reduce((s: Decimal, m: any) => s.plus(m.quantidade), new Decimal(0));
    const res = data.reservations.filter((r: any) => r.item_id === itemId && r.pallet_id === a.pallet_id && r.status === "ativa").reduce((s: Decimal, r: any) => s.plus(r.quantidade), new Decimal(0));
    return { pallet: a.pallet_id as string, disponivel: new Decimal(a.quantidade).minus(out).minus(res).toNumber() };
  }).filter((p) => p.disponivel > 0);
}

/** "Dar Baixa no Estoque": partial or total exit by modality; records a numbered receipt and never goes below zero. */
export function WriteOffButton({ data, picked, done }: { data: WorkspaceData; picked: string[]; done: () => void }) {
  const qc = useQueryClient();
  const supplierName = useSupplierNames();
  const [open, setOpen] = useState(false);
  const [mod, setMod] = useState("coleta");
  const [dados, setDados] = useState<Record<string, string>>({});
  const [qty, setQty] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const ops = useRef(new Map<string, string>());
  const coletaRef = useRef<{ id: string; numero: number } | null>(null);
  const avail = (id: string) => returnBalance(data.moves.filter((m: any) => m.item_id === id), data.reservations.filter((r: any) => r.item_id === id)).available;
  function start() {
    const fornecedores = [...new Set(picked.map((id) => { const d = data.returns.find((r: any) => r.id === data.items.find((i: any) => i.id === id)?.devolucao_id); return data.notes.find((n: any) => n.id === d?.nota_origem_id)?.fornecedor ?? d?.fornecedor; }).filter(Boolean))];
    setDados({ data: new Date().toLocaleDateString("sv-SE", { timeZone: "America/Fortaleza" }), fornecedor: fornecedores.length === 1 ? String(fornecedores[0]) : "" });
    setQty(Object.fromEntries(picked.map((id) => [id, String(avail(id))])));
    ops.current = new Map(); coletaRef.current = null; setOpen(true);
  }
  async function confirm() {
    const miss = missingWriteOffField(mod, dados);
    if (miss) { toast.error(`Informe: ${miss}`); return; }
    for (const id of picked) { const q = Number(qty[id]); if (!(q > 0) || new Decimal(q).gt(avail(id))) { toast.error(`Quantidade inválida para ${itemInfo(data, id).produto} (disponível ${fmtNum(avail(id), 3)})`); return; } }
    setBusy(true);
    try {
      const itens = picked.map((id) => { const info = itemInfo(data, id); const { item: _i, ...rest } = info; return { ...rest, item_id: id, quantidade: Number(qty[id]) }; });
      if (!coletaRef.current) {
        const ins = await supabase.from("devolucao_coletas").insert({ modalidade: mod, dados: dados as any, itens: itens as any }).select("id,numero").single();
        if (ins.error) throw ins.error;
        coletaRef.current = ins.data as any;
      }
      const ref = `C${coletaRef.current!.numero}`;
      const quem = dados["motorista"] || dados["responsavel"] || dados["comprador"] || dados["destinatario"] || dados["fornecedor"] || "—";
      for (const id of picked) {
        let rest = new Decimal(Number(qty[id]));
        const slices = palletSlices(data, id);
        const parts: { pallet: string | null; q: number }[] = [];
        if (slices.length || data.allocations.some((a: any) => a.item_id === id)) { for (const s of slices) { if (rest.lte(0)) break; const q = Decimal.min(rest, s.disponivel); parts.push({ pallet: s.pallet, q: q.toNumber() }); rest = rest.minus(q); } if (rest.gt(0)) throw new Error("Saldo insuficiente nos pallets"); }
        else parts.push({ pallet: null, q: rest.toNumber() });
        for (const p of parts) {
          const key = `${id}:${p.pallet ?? "-"}`;
          if (!ops.current.has(key)) ops.current.set(key, crypto.randomUUID());
          const r = await supabase.rpc("movimentar_devolucao", { _operacao: ops.current.get(key)!, _item: id, _tipo: "saida", _quantidade: p.q, _dados: { pallet_id: p.pallet ?? "", retirado_por: quem, motivo: `${WRITE_OFF_LABEL[mod]} — comprovante ${ref}`, observacoes: dados["observacoes"] ?? "", data_movimento: dados["data"] ? `${dados["data"]}T12:00:00-03:00` : "" } as any });
          if (r.error) throw r.error;
        }
      }
      toast.success(`Baixa registrada — comprovante ${ref}`);
      if (mod === "coleta" || mod === "retirada") {
        const items = itens.map((i) => ({ ...i }));
        downloadBlob(await pickupReceiptPdf({ coleta: ref, fornecedor: supplierName(dados["fornecedor"]), motorista: dados["motorista"] ?? dados["responsavel"] ?? "", placa: dados["placa"] ?? "", conferente: dados["conferente"] ?? dados["funcao"] ?? "", data: (dados["data"] ?? "").split("-").reverse().join("/"), observacoes: dados["observacoes"] ?? "" }, items, totalsByUnit(items)), `comprovante-${ref}.pdf`);
      }
      setOpen(false); done();
      await qc.invalidateQueries({ queryKey: returnsOptions.queryKey }); qc.invalidateQueries({ queryKey: ["devolucao-coletas"] });
    } catch (e: any) { toast.error(`${e.message}. Corrija e confirme novamente; o que já foi baixado não será duplicado.`); } finally { setBusy(false); }
  }
  return <>
    <Button disabled={!picked.length} onClick={start}><PackageMinus className="mr-1 h-4 w-4" />Dar Baixa no Estoque{picked.length ? ` (${picked.length})` : ""}</Button>
    <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}><DialogContent className="max-w-3xl max-h-[90vh] overflow-auto">
      <DialogHeader><DialogTitle>Dar baixa no estoque de devoluções</DialogTitle></DialogHeader>
      <div><Label>Modalidade</Label><select aria-label="Modalidade da baixa" className="h-9 w-full border rounded px-2 bg-background" value={mod} onChange={(e) => setMod(e.target.value)}>{Object.entries(WRITE_OFF_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      <div className="grid sm:grid-cols-3 gap-2">{(WRITE_OFF_FIELDS[mod] ?? []).map((f) => <div key={f.key}><Label className="text-[11px]">{f.label}{f.required ? " *" : ""}</Label><Input aria-label={f.label} type={f.type ?? "text"} className="h-9" value={f.key === "fornecedor" ? supplierName(dados[f.key]) : dados[f.key] ?? ""} onChange={(e) => setDados({ ...dados, [f.key]: e.target.value })} /></div>)}</div>
      {mod === "refaturamento" && <p className="text-xs text-muted-foreground">Registre a baixa somente quando a mercadoria sair fisicamente.</p>}
      <table className="table-erp w-full"><thead><tr><th>NF dev. / origem</th><th>Produto</th><th>Lote</th><th>Classif.</th><th className="text-right">Disponível</th><th>Quantidade da baixa</th></tr></thead><tbody>
        {picked.map((id) => { const i = itemInfo(data, id); return <tr key={id}><td>{i.nfDev} / {i.nfOrig}</td><td>{i.codigo} · {i.produto}</td><td>{i.lote || "—"}</td><td>{i.classif}</td><td className="text-right">{fmtNum(avail(id), 3)} {i.unidade}</td>
          <td><Input aria-label={`Quantidade da baixa ${i.produto}`} type="number" min="0" step="0.001" className="h-8 w-28" value={qty[id] ?? ""} onChange={(e) => setQty({ ...qty, [id]: e.target.value })} />{Number(qty[id]) > avail(id) && <span className="text-xs text-destructive-ink block">Acima do saldo</span>}</td></tr>; })}
      </tbody></table>
      <DialogFooter><Button disabled={busy} onClick={confirm}>{busy ? "Registrando…" : "Confirmar baixa"}</Button></DialogFooter>
    </DialogContent></Dialog>
  </>;
}

/** Numbered receipts of every write-off, with reprint and later upload of the signed copy. */
export function CollectionsTab() {
  const qc = useQueryClient();
  const supplierName = useSupplierNames();
  const { data = [] } = useQuery({ queryKey: ["devolucao-coletas"], queryFn: async () => { const r = await supabase.from("devolucao_coletas").select("*").order("numero", { ascending: false }); if (r.error) throw r.error; return r.data; } });
  const [busy, setBusy] = useState<string | null>(null);
  async function reprint(c: any) {
    const d = c.dados ?? {}; const items = (c.itens ?? []) as PickupItem[];
    downloadBlob(await pickupReceiptPdf({ coleta: `C${c.numero}`, fornecedor: supplierName(d.fornecedor), motorista: d.motorista ?? d.responsavel ?? "", placa: d.placa ?? "", conferente: d.conferente ?? d.funcao ?? "", data: String(d.data ?? "").split("-").reverse().join("/"), observacoes: d.observacoes ?? "" }, items, totalsByUnit(items)), `comprovante-C${c.numero}.pdf`);
  }
  async function attach(c: any, file: File) {
    setBusy(c.id);
    try {
      const { data: u } = await supabase.auth.getUser();
      const path = `coletas/${u.user?.id}/${c.id}/${Date.now()}-${file.name.replace(/[^\w.\-]/g, "_")}`;
      const up = await supabase.storage.from("ocorrencias").upload(path, file, { contentType: file.type || undefined }); if (up.error) throw up.error;
      const r = await supabase.rpc("anexar_comprovante_coleta", { _id: c.id, _path: path }); if (r.error) throw r.error;
      toast.success("Comprovante assinado anexado"); qc.invalidateQueries({ queryKey: ["devolucao-coletas"] });
    } catch (e: any) { toast.error(e.message); } finally { setBusy(null); }
  }
  async function open(path: string) { const s = await supabase.storage.from("ocorrencias").createSignedUrl(path, 600); if (s.data) window.open(s.data.signedUrl, "_blank"); else toast.error("Não foi possível abrir"); }
  return <div className="overflow-auto"><table className="table-erp min-w-max"><thead><tr><th>Comprovante</th><th>Modalidade</th><th>Data</th><th>Fornecedor / destinatário</th><th>Itens</th><th>Total</th><th>Assinado</th><th /></tr></thead><tbody>
    {data.map((c: any) => { const d = c.dados ?? {}; const items = (c.itens ?? []) as PickupItem[]; return <tr key={c.id}><td>C{c.numero}</td><td>{WRITE_OFF_LABEL[c.modalidade] ?? c.modalidade}</td><td>{String(d.data ?? "").split("-").reverse().join("/") || fmtDateTime(c.created_at)}</td><td>{supplierName(d.fornecedor) || d.destinatario || d.comprador || d.responsavel || "—"}</td><td>{items.length}</td><td>{totalsByUnit(items)}</td>
      <td>{(c.anexos ?? []).length ? (c.anexos as string[]).map((p, i) => <button key={p} className="underline mr-1" onClick={() => open(p)}>via {i + 1}</button>) : <span className="text-muted-foreground">Pendente</span>}</td>
      <td className="whitespace-nowrap"><Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => reprint(c)}><Printer className="h-3 w-3 mr-1" />Reimprimir</Button>
        <label className="ml-2 text-xs underline cursor-pointer inline-flex items-center gap-1"><Paperclip className="h-3 w-3" />{busy === c.id ? "Enviando…" : "Anexar assinado"}<input type="file" accept=".pdf,.jpg,.jpeg,.png" className="sr-only" disabled={busy === c.id} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) attach(c, f); }} /></label></td></tr>; })}
    {!data.length && <tr><td colSpan={8} className="text-center text-muted-foreground py-6">Nenhum comprovante emitido.</td></tr>}
  </tbody></table></div>;
}

/** Every physical exit, kept permanently; reconciliation adjustments are shown as such. */
export function ExitsHistory({ data, search }: { data: WorkspaceData; search: string }) {
  const rows = data.moves.filter((m: any) => m.tipo === "saida").map((m: any) => ({ m, i: itemInfo(data, m.item_id) }))
    .filter(({ m, i }) => `${i.nfDev} ${i.nfOrig} ${i.codigo} ${i.produto} ${i.lote} ${m.motivo} ${m.retirado_por}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a: any, b: any) => String(b.m.data_movimento).localeCompare(String(a.m.data_movimento)));
  return <div className="overflow-auto"><table className="table-erp min-w-max"><thead><tr><th>Data</th><th>NF dev. / origem</th><th>Produto</th><th>Lote</th><th>Classif.</th><th className="text-right">Quantidade</th><th>Modalidade / motivo</th><th>Retirado por</th><th>Observações</th></tr></thead><tbody>
    {rows.map(({ m, i }: any) => <tr key={m.id}><td>{fmtDateTime(m.data_movimento)}</td><td>{i.nfDev} / {i.nfOrig}</td><td>{i.codigo} · {i.produto}</td><td>{i.lote || "—"}</td><td>{i.classif}</td><td className="text-right">{fmtNum(m.quantidade, 3)} {m.unidade}</td><td>{m.motivo}</td><td>{m.retirado_por || "—"}</td><td>{m.observacoes}</td></tr>)}
    {!rows.length && <tr><td colSpan={9} className="text-center text-muted-foreground py-6">Nenhuma saída registrada.</td></tr>}
  </tbody></table></div>;
}
