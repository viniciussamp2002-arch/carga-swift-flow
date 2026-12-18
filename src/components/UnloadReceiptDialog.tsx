import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Search, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSupplierNames } from "@/hooks/useSupplierNames";
import { RECEIPT_STATUS, exactNumberPick, receiptFormError, type OfficeReading } from "@/lib/office-mobile";
import { parseMoneyBR } from "@/lib/finance-summary";
import { fiscalItems } from "@/lib/returns-rules";
import { fmtBRL, fmtNum } from "@/lib/format";

export type ReceiptNote = { id: string; numero: string; cliente?: string | null; fornecedor?: string | null; cnpj_emissor?: string | null; cidade?: string | null; uf?: string | null };
const FIELDS = "id,numero,cliente,fornecedor,cnpj_emissor,cidade,uf";
export type PendingReceiptPhoto = { id: string; storage_path: string; observacao: string; leitura: OfficeReading | null; created_by_nome: string; created_at: string };
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza" }).format(new Date());

/** Office registration of a client unloading receipt: one amount for all linked notes, saved only by the existing RPC. */
export function UnloadReceiptDialog({ userId, preNotes = [], photo, onClose }: { userId: string; preNotes?: ReceiptNote[]; photo?: PendingReceiptPhoto; onClose: () => void }) {
  const qc = useQueryClient();
  const supplierName = useSupplierNames();
  const [id] = useState(() => crypto.randomUUID());
  const [notes, setNotes] = useState<ReceiptNote[]>(preNotes);
  const [q, setQ] = useState(""); const [found, setFound] = useState<ReceiptNote[] | null>(null); const [searching, setSearching] = useState(false);
  const read = photo?.leitura ?? null;
  const [valor, setValor] = useState(() => (read?.valor && read.valor > 0 ? read.valor.toFixed(2).replace(".", ",") : ""));
  const [data, setData] = useState(() => (read?.data && /^\d{4}-\d{2}-\d{2}$/.test(read.data) && read.data <= hoje() ? read.data : hoje())); const [situacao, setSituacao] = useState("nao_cobrado");
  const [obs, setObs] = useState(photo?.observacao ?? ""); const [file, setFile] = useState<File | null>(null); const [busy, setBusy] = useState(false);
  const uploaded = useRef<{ file: File; path: string } | null>(null);
  const ids = notes.map((n) => n.id);
  const { data: itens = [], isFetching: loadingItems } = useQuery({
    queryKey: ["recibo-descarga-itens", ids], enabled: ids.length > 0,
    queryFn: async () => { const r = await supabase.from("notas_fiscais").select("id,itens_xml").in("id", ids); if (r.error) throw r.error; return r.data; },
  });
  const products = useMemo(() => notes.map((n) => ({ note: n, items: fiscalItems(itens.find((x) => x.id === n.id)?.itens_xml) })), [notes, itens]);
  const { data: photoUrl } = useQuery({
    queryKey: ["recibo-descarga-foto-url", photo?.storage_path], enabled: !!photo, staleTime: 5 * 60_000,
    queryFn: async () => (await supabase.storage.from("comprovantes").createSignedUrl(photo?.storage_path ?? "", 600)).data?.signedUrl ?? null,
  });
  const numero = parseMoneyBR(valor);
  const err = !notes.length ? "Informe a nota fiscal do recibo" : receiptFormError({ valor: numero, data, hoje: hoje() });

  async function search() {
    const term = q.trim().replace(/[,()%*\\]/g, " ").trim();
    if (!term) return;
    setSearching(true);
    const digits = term.replace(/\D/g, "");
    let query = supabase.from("notas_fiscais").select(FIELDS).limit(50);
    query = digits.length === 44 ? query.eq("chave_nfe", digits) : /^\d+$/.test(term) ? query.ilike("numero", `%${term.replace(/^0+/, "")}%`) : query.ilike("cliente", `%${term}%`);
    const r = await query.order("numero");
    setSearching(false);
    if (r.error) { toast.error("Não foi possível pesquisar a nota"); return; }
    const rows = (r.data as ReceiptNote[]).filter((n) => !ids.includes(n.id));
    const sole = r.data.length < 50 ? exactNumberPick(term, rows) : null;
    if (sole) { setNotes([...notes, sole]); setFound(null); setQ(""); } else setFound(rows);
  }

  async function salvar() {
    if (err) { toast.error(err); return; }
    if (file && !/^(image\/|application\/pdf)/.test(file.type)) { toast.error("Anexe foto ou PDF do recibo"); return; }
    if (file && file.size > 15 * 1024 * 1024) { toast.error("Arquivo acima de 15 MB"); return; }
    setBusy(true);
    try {
      let path: string | null = null;
      if (file && !photo) {
        if (uploaded.current?.file === file) path = uploaded.current.path;
        else {
          const ext = (file.name.split(".").pop() || (file.type === "application/pdf" ? "pdf" : "jpg")).toLowerCase();
          path = `escritorio/${userId}/recibo-${crypto.randomUUID()}.${ext}`;
          const up = await supabase.storage.from("comprovantes").upload(path, file, { contentType: file.type, upsert: false });
          if (up.error) throw new Error("Falha ao enviar o anexo; recibo não registrado");
          uploaded.current = { file, path };
        }
      }
      const dados = { cliente: notes[0]?.cliente ?? "", valor: numero, data_descarga: data, situacao, observacao: obs.trim(), ...(path ? { comprovante_path: path } : {}), notas: ids };
      // A pending phone photo becomes the receipt attachment on the server; it can be assigned only once.
      const { error } = photo ? await supabase.rpc("atribuir_foto_recibo_descarga", { _foto: photo.id, _id: id, _dados: dados }) : await supabase.rpc("registrar_recibo_descarga_cliente", { _id: id, _dados: dados });
      if (error) throw error;
      toast.success(`Recibo de descarga de ${fmtBRL(numero ?? 0)} registrado — o valor já aparece na Descarga do Financeiro`);
      qc.invalidateQueries();
      onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Recibo não registrado"); } finally { setBusy(false); }
  }

  return <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
    <DialogContent className="max-w-2xl max-h-[92vh] overflow-auto">
      <DialogHeader><DialogTitle>{photo ? "Atribuir foto de recibo à nota" : "Novo recibo de descarga no cliente"}</DialogTitle><DialogDescription>Um único valor por recibo, mesmo com várias notas. O valor entra na coluna Descarga do Financeiro.</DialogDescription></DialogHeader>
      <div className="grid gap-3 text-sm">
        {photo && <div className="rounded-md border bg-muted/40 p-2">
          <div className="text-xs text-muted-foreground mb-1">Foto enviada pelo celular{photo.created_by_nome ? ` por ${photo.created_by_nome}` : ""}</div>
          {photoUrl ? <a href={photoUrl} target="_blank" rel="noreferrer" title="Abrir a foto em tamanho real"><img src={photoUrl} alt="Recibo de descarga fotografado" className="max-h-80 w-full rounded object-contain bg-background" /></a> : <div className="h-40 grid place-items-center text-xs text-muted-foreground">Carregando a foto…</div>}
        </div>}
        <div>
          <Label htmlFor="receipt-note-search">Nota fiscal *</Label>
          <div className="flex gap-2"><Input id="receipt-note-search" placeholder="Número da nota, cliente ou chave de acesso" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void search(); } }} />
            <Button variant="outline" onClick={() => void search()} disabled={searching || !q.trim()}>{searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}Buscar</Button></div>
          {found && <ul className="mt-2 divide-y rounded-md border bg-card max-h-48 overflow-auto">
            {found.map((n) => <li key={n.id}><button type="button" className="w-full text-left px-3 py-2 hover:bg-muted" onClick={() => { setNotes([...notes, n]); setFound(null); setQ(""); }}><b>NF {n.numero}</b> <span className="text-xs text-muted-foreground">{supplierName(n.fornecedor ?? "", n.cnpj_emissor)} · {n.cliente} · {n.cidade}</span></button></li>)}
            {!found.length && <li className="px-3 py-2 text-muted-foreground">Nenhuma nota encontrada.</li>}
          </ul>}
        </div>
        {products.map(({ note: n, items }) => <div key={n.id} className="rounded-md border bg-muted/40 p-2">
          <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><b className="font-mono">NF {n.numero}</b> · {n.cliente || "—"}<div className="text-xs text-muted-foreground">{supplierName(n.fornecedor ?? "", n.cnpj_emissor)} · {[n.cidade, n.uf].filter(Boolean).join("/") || "—"}</div></div>
            <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Remover NF ${n.numero}`} onClick={() => setNotes(notes.filter((x) => x.id !== n.id))}><X className="h-4 w-4" /></Button></div>
          {items.length ? <table className="mt-2 w-full text-xs"><thead><tr className="text-left text-muted-foreground"><th className="font-medium">Código</th><th className="font-medium">Produto</th><th className="font-medium text-right">Qtd.</th><th className="font-medium pl-2">Un.</th></tr></thead>
            <tbody>{items.map((i) => <tr key={i.numero} className="border-t"><td className="font-mono pr-2">{i.codigo}</td><td>{i.descricao}</td><td className="text-right">{fmtNum(i.quantidade, 2)}</td><td className="pl-2">{i.unidade}</td></tr>)}</tbody></table>
            : <p className="mt-1 text-xs text-muted-foreground">{loadingItems ? "Carregando produtos…" : "Nota sem produtos cadastrados no sistema."}</p>}
        </div>)}
        <div className="grid grid-cols-2 gap-3">
          <div><Label htmlFor="receipt-value">Valor da descarga (R$) *</Label><Input id="receipt-value" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} /></div>
          <div><Label htmlFor="receipt-date">Data da descarga *</Label><Input id="receipt-date" type="date" max={hoje()} value={data} onChange={(e) => setData(e.target.value)} /></div>
        </div>
        {!photo && <div><Label htmlFor="receipt-file">Recibo (foto ou PDF)</Label><Input id="receipt-file" type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>}
        <div><Label htmlFor="receipt-status">Situação da cobrança</Label><select id="receipt-status" className="h-9 w-full rounded-md border bg-background px-2" value={situacao} onChange={(e) => setSituacao(e.target.value)}>{Object.entries(RECEIPT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><Label htmlFor="receipt-obs">Observação</Label><Textarea id="receipt-obs" rows={2} value={obs} onChange={(e) => setObs(e.target.value)} /></div>
      </div>
      <DialogFooter><Button variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button><Button disabled={busy || !!err} onClick={() => void salvar()}>{busy ? "Registrando…" : "Registrar recibo"}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
