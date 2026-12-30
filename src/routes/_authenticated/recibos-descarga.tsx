import { pageHead } from "@/lib/page-head";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MoreHorizontal, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { NotaLinks } from "@/components/Consulta";
import { UnloadReceiptDialog, type PendingReceiptPhoto } from "@/components/UnloadReceiptDialog";
import { RECEIPT_STATUS } from "@/lib/office-mobile";
import { fmtBRL, fmtDate, fmtDateTime } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/recibos-descarga")({
  head: () => pageHead("Recibos de Descarga no Cliente", "Recibos de descarga pagos no cliente, com situação da cobrança e notas vinculadas."),
  component: Receipts,
});

const d = (v: string | null | undefined) => (v ? fmtDate(v.slice(0, 10) + "T12:00") : "—");
const TONE: Record<string, string> = { nao_cobrado: "bg-warning/20 text-warning-tint-foreground", cobrado: "bg-info/15 text-info", recebido: "bg-success/15 text-success-ink" };

function Receipts() {
  const { canFinance, canWrite, user } = useAuth();
  const qc = useQueryClient();
  const [situacao, setSituacao] = useState("");
  const [busca, setBusca] = useState("");
  const [image, setImage] = useState<{ url: string; pdf: boolean } | null>(null);
  const [novo, setNovo] = useState(false);
  const [atribuir, setAtribuir] = useState<PendingReceiptPhoto | null>(null);
  const { data: fotos = [] } = useQuery({
    queryKey: ["recibo-descarga-fotos-pendentes"], enabled: canFinance,
    queryFn: async () => {
      const r = await supabase.from("recibo_descarga_fotos").select("id,storage_path,observacao,leitura,created_by_nome,created_at").is("recibo_id", null).eq("descartado", false).order("created_at").limit(200);
      if (r.error) throw r.error;
      const rows = r.data as unknown as PendingReceiptPhoto[];
      const urls = rows.length ? (await supabase.storage.from("comprovantes").createSignedUrls(rows.map((x) => x.storage_path), 900)).data ?? [] : [];
      return rows.map((x) => ({ ...x, url: urls.find((u) => u.path === x.storage_path)?.signedUrl ?? null }));
    },
  });
  async function descartar(f: PendingReceiptPhoto) {
    const motivo = window.prompt("Motivo para descartar esta foto de recibo:")?.trim() ?? "";
    if (!motivo) return;
    const res = await supabase.rpc("descartar_foto_recibo_descarga", { _foto: f.id, _motivo: motivo });
    if (res.error) toast.error(res.error.message); else { toast.success("Foto descartada"); qc.invalidateQueries({ queryKey: ["recibo-descarga-fotos-pendentes"] }); }
  }
  const { data = [], isPending, error } = useQuery({
    queryKey: ["recibos-descarga-cliente"], enabled: canFinance,
    queryFn: async () => { const r = await supabase.from("recibos_descarga_cliente").select("*,recibo_descarga_cliente_notas(notas_fiscais(id,numero))").order("numero", { ascending: false }); if (r.error) throw r.error; return r.data as any[]; },
  });
  if (!canFinance) return <p>Acesso aos recibos de descarga não autorizado.</p>;
  const rows = data.filter((r) => (situacao === "cancelado" ? r.cancelado : !r.cancelado && (!situacao || r.situacao === situacao)))
    .filter((r) => !busca || `${r.numero} ${r.cliente} ${(r.recibo_descarga_cliente_notas ?? []).map((n: any) => n.notas_fiscais?.numero).join(" ")}`.toLowerCase().includes(busca.toLowerCase()));
  const total = rows.reduce((s, r) => s + Number(r.valor), 0);
  async function change(r: any, to: string) {
    let motivo = "";
    if (to === "cancelado") { motivo = window.prompt(`Motivo do cancelamento do recibo nº ${r.numero}:`)?.trim() ?? ""; if (!motivo) return; }
    let fatura = "";
    if (to === "cobrado") { fatura = window.prompt(`Número da fatura do recibo nº ${r.numero}:`)?.trim() ?? ""; if (!fatura) return; }
    const res = await supabase.rpc("atualizar_recibo_descarga_cliente", { _id: r.id, _situacao: to, ...(motivo ? { _motivo: motivo } : {}), ...(fatura ? { _fatura: fatura } : {}) });
    if (res.error) toast.error(res.error.message); else { toast.success(to === "cancelado" ? "Recibo cancelado" : `Recibo marcado como ${RECEIPT_STATUS[to]?.toLowerCase()}`); qc.invalidateQueries({ queryKey: ["recibos-descarga-cliente"] }); qc.invalidateQueries({ queryKey: ["finance-dashboard-extras"] }); }
  }
  async function view(r: any) {
    const res = await supabase.storage.from("comprovantes").createSignedUrl(r.comprovante_path, 600);
    if (res.data) setImage({ url: res.data.signedUrl, pdf: /\.pdf$/i.test(r.comprovante_path) }); else toast.error("Comprovante disponível apenas para o escritório");
  }
  return <div>
    <PageHeader title="Recibos de Descarga no Cliente" subtitle="Cada recibo tem um único valor, mesmo vinculado a várias notas. Cadastre aqui pelo número da nota, na baixa da entrega ou pelo Portal Mobile do Escritório."
      actions={<><Input aria-label="Buscar recibo" className="h-8 w-52" placeholder="Buscar nº, cliente ou NF" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select aria-label="Situação da cobrança" className="h-8 border rounded-md px-2 bg-background text-sm" value={situacao} onChange={(e) => setSituacao(e.target.value)}><option value="">Todas as situações</option>{Object.entries(RECEIPT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}<option value="cancelado">Cancelados</option></select>
        {canWrite && <Button size="sm" className="h-8" onClick={() => setNovo(true)}><Plus className="h-4 w-4" />Novo recibo</Button>}</>} />
    {error && <p className="text-sm text-destructive-ink mb-2">Não foi possível carregar os recibos.</p>}
    {fotos.length > 0 && <section aria-label="Fotos pendentes de atribuição" className="mb-3 rounded-md border border-warning/50 bg-warning/10 p-3">
      <h2 className="text-sm font-semibold">Fotos pendentes de atribuição ({fotos.length})</h2>
      <p className="text-xs text-muted-foreground mb-2">Recibos fotografados pelo celular, ainda sem nota e sem valor. Nada entra no Financeiro até a atribuição.</p>
      <ul className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]">{fotos.map((f) => <li key={f.id} className="rounded-md border bg-card p-2 text-xs">
        <button type="button" className="block w-full" onClick={() => f.url && setImage({ url: f.url, pdf: false })} aria-label="Ampliar foto do recibo">{f.url ? <img src={f.url} alt="Recibo de descarga fotografado" loading="lazy" className="h-36 w-full rounded object-cover bg-muted" /> : <div className="h-36 grid place-items-center bg-muted rounded text-muted-foreground">Foto indisponível</div>}</button>
        <div className="mt-1 font-medium truncate">{f.created_by_nome || "—"}</div><div className="text-muted-foreground">{fmtDateTime(f.created_at)}</div>
        {f.observacao && <div className="truncate" title={f.observacao}>{f.observacao}</div>}
        {canWrite && <div className="mt-2 flex gap-1"><Button size="sm" className="h-7 flex-1 text-xs" onClick={() => setAtribuir(f)}>Atribuir à nota</Button><Button size="sm" variant="ghost" className="h-7 text-xs text-destructive-ink" onClick={() => descartar(f)}>Descartar</Button></div>}
      </li>)}</ul>
    </section>}
    <div className="bg-card border rounded-md overflow-auto"><table className="table-erp min-w-max">
      <thead><tr><th>Nº</th><th>Data da descarga</th><th>Cliente</th><th>Notas fiscais</th><th>Situação</th><th>Cobrado em</th><th>Recebido em</th><th>Registrado por</th><th>Observação</th><th className="text-right">Valor</th><th className="w-10" /></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.id} className={r.cancelado ? "opacity-60" : ""}>
        <td className="font-mono">{r.numero}</td><td>{d(r.data_descarga)}</td><td>{r.cliente || "—"}</td>
        <td><NotaLinks notas={(r.recibo_descarga_cliente_notas ?? []).map((n: any) => n.notas_fiscais).filter(Boolean)} />{!(r.recibo_descarga_cliente_notas ?? []).length && "—"}</td>
        <td>{r.cancelado ? <span title={r.cancelado_motivo ?? ""}>Cancelado</span> : <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${TONE[r.situacao] ?? ""}`}>{RECEIPT_STATUS[r.situacao] ?? r.situacao}</span>}</td>
        <td>{d(r.cobrado_em)}</td><td>{d(r.recebido_em)}</td><td title={fmtDateTime(r.created_at)}>{r.created_by_nome || "—"}</td><td className="max-w-56 truncate" title={r.observacao}>{r.observacao || "—"}</td>
        <td className="text-right">{fmtBRL(Number(r.valor))}</td>
        <td><DropdownMenu><DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Ações do recibo ${r.numero}`}><MoreHorizontal /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
          {r.comprovante_path && <DropdownMenuItem onSelect={() => view(r)}>Ver comprovante</DropdownMenuItem>}
          {!r.cancelado && <><DropdownMenuSeparator />{Object.entries(RECEIPT_STATUS).filter(([k]) => k !== r.situacao).map(([k, v]) => <DropdownMenuItem key={k} onSelect={() => change(r, k)}>Marcar como {v.toLowerCase()}</DropdownMenuItem>)}
            {canWrite && <><DropdownMenuSeparator /><DropdownMenuItem className="text-destructive-ink" onSelect={() => change(r, "cancelado")}>Cancelar recibo</DropdownMenuItem></>}</>}
        </DropdownMenuContent></DropdownMenu></td></tr>)}
        {!rows.length && <tr><td colSpan={11} className="text-center text-muted-foreground py-6">{isPending ? "Carregando…" : "Nenhum recibo de descarga registrado."}</td></tr>}</tbody>
      <tfoot><tr className="font-bold border-t-2"><td colSpan={9}>{rows.length} recibos</td><td className="text-right">{fmtBRL(total)}</td><td /></tr></tfoot>
    </table></div>
    <Dialog open={!!image} onOpenChange={(o) => !o && setImage(null)}><DialogContent className="max-w-3xl max-h-[92vh] overflow-auto"><DialogHeader><DialogTitle>Comprovante do recibo</DialogTitle></DialogHeader>{image && (image.pdf ? <a className="text-primary underline" href={image.url} target="_blank" rel="noreferrer">Abrir o PDF do recibo</a> : <img src={image.url} alt="Recibo de descarga fotografado" className="w-full" />)}</DialogContent></Dialog>
    {novo && user && <UnloadReceiptDialog userId={user.id} onClose={() => setNovo(false)} />}
    {atribuir && user && <UnloadReceiptDialog key={atribuir.id} userId={user.id} photo={atribuir} onClose={() => setAtribuir(null)} />}
  </div>;
}
