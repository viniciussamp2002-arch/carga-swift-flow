import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useClientAliases } from "@/hooks/useClientAliases";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { FilterTh } from "@/components/ColumnFilter";
import { NotaLinks } from "@/components/Consulta";
import { applyColumnFilters, cascadeOptions, sortRows, type ColFilters, type ColSort, type Getters } from "@/lib/column-filters";
import { joinDistinct } from "@/lib/supplier-billing";
import { fmtBRL, fmtDate, fmtNum } from "@/lib/format";
import type { SentDocument } from "@/lib/billing-documents";

const day = (v: string) => fmtDate(v.slice(0, 10) + "T12:00");
export function PiracanjubaSent({ lines, rows, dff, paid, onReverse, onUndo, onFile }: {
  lines: SentDocument[]; rows: { id: string; raw: any }[]; dff: Map<string, { dff: string; chave_cte: string }>; paid: boolean;
  onReverse: (p: any) => void; onUndo: (c: SentDocument["cobranca"]) => void; onFile: (path: string) => void;
}) {
  const alias = useClientAliases();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [cf, setCf] = useState<ColFilters>({});
  const [sort, setSort] = useState<ColSort>({ key: "envio", dir: "desc", default: true });
  const [selected, setSelected] = useState<string[]>([]);
  const [payment, setPayment] = useState<{ lines: SentDocument[]; data: string; obs: string; pedido: string } | null>(null);
  const fin = new Map(rows.map((r) => [r.id, r]));
  const notes = (l: SentDocument) => l.items.map((i) => fin.get(i.financeiro_id)?.raw.notas_fiscais).filter(Boolean);
  const get: Getters<SentDocument> = {
    carga: (l) => joinDistinct(notes(l).map((n) => n.carga_entrada?.numero_transporte)),
    nf: (l) => notes(l).map((n) => String(n.numero)).join(" / "),
    frete: (l) => fmtBRL(l.valor),
    dff: (l) => joinDistinct(l.items.map((i) => dff.get(i.nota_id)?.dff)),
    doc: (l) => `${l.tipo === "nfse" ? "NFS-e" : "CT-e"} ${l.documento || "Não informado"}`,
    cliente: (l) => joinDistinct(notes(l).map((n) => alias(n.cliente, n.cnpj_destinatario))),
    cidade: (l) => joinDistinct(notes(l).map((n) => `${n.cidade}/${n.uf}`)),
    cobranca: (l) => l.cobranca.titulo || `#${l.cobranca.numero} (sem título)`,
    envio: (l) => day(l.cobranca.enviada_em),
    situacao: (l) => l.antigo && l.saldo > 0 ? "Pagamento antigo sem identificação" : l.saldo <= 0 ? "Pago" : l.recebido > 0 ? "Parcial" : "Aguardando pagamento",
  };
  const base = lines.filter((l) => paid ? l.saldo <= 0 : l.cobranca.situacao === "enviada")
    .filter((l) => !q || Object.values(get).some((g) => g(l).toLowerCase().includes(q.toLowerCase())));
  const list = sortRows(applyColumnFilters(base, cf, get), sort, get, { envio: (l) => Date.parse(l.cobranca.enviada_em), frete: (l) => l.valor });
  const chosen = lines.filter((l) => selected.includes(l.key) && l.saldo > 0 && !l.antigo);
  const total = chosen.reduce((s, l) => s + l.saldo, 0);
  const ready = list.filter((l) => l.saldo > 0 && !l.antigo);
  const th = (key: string, label: string) => <FilterTh label={label} colKey={key} options={() => cascadeOptions(base, cf, get, key)} filters={cf} setFilters={setCf} sort={sort} setSort={setSort} />;
  const mutation = useMutation({
    mutationFn: async (p: NonNullable<typeof payment>) => {
      const r = await supabase.rpc("quitar_documentos_cobranca", { _financeiros: p.lines.flatMap((l) => l.items.map((i) => i.financeiro_id)), _data: p.data, _obs: p.obs, _pedido: p.pedido });
      if (r.error) throw r.error;
    },
    onSuccess: () => { toast.success("Pagamento registrado nos documentos selecionados"); setPayment(null); setSelected([]); qc.invalidateQueries({ queryKey: ["finance-billing"] }); },
    onError: (e: any) => toast.error(e.message || "Não foi possível registrar o pagamento"),
  });
  return <>
    <div className="flex flex-wrap items-center gap-2 mb-2">
      <Input aria-label="Buscar nos envios" placeholder="Buscar CT-e, nota, cliente, título..." className="h-9 w-72" value={q} onChange={(e) => setQ(e.target.value)} />
      <Button variant="ghost" size="sm" onClick={() => { setCf({}); setSort({ key: "envio", dir: "desc", default: true }); setQ(""); }}>Limpar filtros</Button>
      {!paid && <><span className="ml-auto text-sm">{chosen.length} documento(s) selecionado(s) · <b>{fmtBRL(total)}</b></span><Button disabled={!chosen.length || mutation.isPending} onClick={() => setPayment({ lines: chosen, data: new Date().toLocaleDateString("sv-SE", { timeZone: "America/Fortaleza" }), obs: "", pedido: crypto.randomUUID() })}>Dar baixa nos selecionados</Button></>}
    </div>
    {!paid && <p className="text-xs text-muted-foreground mb-2">Cada linha é um CT-e / NFS-e. A baixa quita só os documentos marcados; os demais continuam aguardando pagamento.</p>}
    <div className="bg-card border rounded-md overflow-auto"><table className="table-erp min-w-max"><thead><tr>
      {!paid && <th><Checkbox aria-label="Selecionar documentos pendentes" checked={ready.length > 0 && ready.every((l) => selected.includes(l.key))} disabled={!ready.length} onCheckedChange={(v) => setSelected(v === true ? [...new Set([...selected, ...ready.map((l) => l.key)])] : selected.filter((k) => !ready.some((l) => l.key === k)))} /></th>}
      {th("carga", "Carga")}{th("nf", "Notas")}{th("frete", "Frete")}{th("dff", "DFF")}{th("doc", "CT-e / NFS-e")}{th("cliente", "Cliente")}{th("cidade", "Cidade / UF")}<th className="text-right">Peso</th>{th("cobranca", "Cobrança / título")}{th("envio", "Enviado em")}<th className="text-right">Recebido</th><th className="text-right">Saldo</th>{th("situacao", "Situação")}<th>Histórico / ações</th>
    </tr></thead><tbody>{list.map((l, index) => {
      const pays = l.pagamentos as any[];
      return <tr key={l.key} className={index > 0 && list[index - 1]?.cobranca.id !== l.cobranca.id ? "border-t-2 border-border" : ""}>
        {!paid && <td><Checkbox aria-label={`Selecionar ${get["doc"]!(l)} cobrança ${l.cobranca.numero}`} disabled={l.saldo <= 0 || l.antigo} checked={selected.includes(l.key)} onCheckedChange={(v) => setSelected(v === true ? [...new Set([...selected, l.key])] : selected.filter((k) => k !== l.key))} /></td>}
        <td>{get["carga"]!(l) || "—"}</td><td><NotaLinks notas={notes(l).map((n) => ({ id: n.id, numero: String(n.numero) }))} /></td><td className="text-right">{fmtBRL(l.valor)}</td><td>{get["dff"]!(l)}</td><td className="font-mono">{get["doc"]!(l)}</td><td>{get["cliente"]!(l)}</td><td>{get["cidade"]!(l)}</td><td className="text-right">{fmtNum(notes(l).reduce((s, n) => s + Number(n.peso ?? 0), 0), 2)}</td>
        <td><b>{get["cobranca"]!(l)}</b><div className="text-[10px] text-muted-foreground">Envio #{l.cobranca.numero}</div></td><td>{day(l.cobranca.enviada_em)}</td><td className="text-right">{l.antigo && l.saldo > 0 ? "Não identificado" : fmtBRL(l.recebido)}</td><td className="text-right">{l.antigo && l.saldo > 0 ? "Conferir pagamento antigo" : fmtBRL(l.saldo)}</td><td className={l.saldo <= 0 ? "text-success-ink" : "text-muted-foreground"}>{get["situacao"]!(l)}</td>
        <td className="text-xs">{pays.map((p) => <div key={p.id} className={p.estornado ? "line-through text-muted-foreground" : ""}>{day(p.data_pagamento)}{p.estornado ? " · estornado" : <> <button className="underline text-destructive-ink ml-1" onClick={() => onReverse(p)}>Estornar pagamento</button>{p.comprovante_path && <button className="underline ml-1" onClick={() => onFile(p.comprovante_path)}>Comprovante</button>}</>}</div>)}
          {l.cobranca.situacao === "enviada" && !lines.some((x) => x.cobranca.id === l.cobranca.id && (x.recebido > 0 || x.antigo)) && <button className="underline text-muted-foreground" onClick={() => onUndo(l.cobranca)}>Desfazer envio #{l.cobranca.numero}</button>}
        </td>
      </tr>;
    })}{!list.length && <tr><td colSpan={paid ? 14 : 15} className="text-center text-muted-foreground py-6">{paid ? "Nenhum documento pago neste filtro." : "Nenhum documento enviado neste filtro."}</td></tr>}</tbody></table></div>
    <Dialog open={!!payment} onOpenChange={(o) => !o && !mutation.isPending && setPayment(null)}><DialogContent><DialogHeader><DialogTitle>Baixa dos documentos selecionados</DialogTitle></DialogHeader>
      {payment && <><p className="text-sm">{payment.lines.length} CT-e(s) / NFS-e(s) · <b>{fmtBRL(payment.lines.reduce((s, l) => s + l.saldo, 0))}</b></p><p className="text-xs text-muted-foreground">Os demais documentos não serão baixados. Esta confirmação quita integralmente o saldo dos selecionados.</p>
        <div><Label htmlFor="document-payment-date">Data do pagamento</Label><Input id="document-payment-date" type="date" value={payment.data} onChange={(e) => setPayment({ ...payment, data: e.target.value })} /></div><div><Label htmlFor="document-payment-obs">Observação do pagamento</Label><Input id="document-payment-obs" value={payment.obs} onChange={(e) => setPayment({ ...payment, obs: e.target.value })} /></div>
        <DialogFooter><Button disabled={mutation.isPending || !payment.data} onClick={() => mutation.mutate(payment)}>Confirmar pagamento dos selecionados</Button></DialogFooter></>}
    </DialogContent></Dialog>
  </>;
}