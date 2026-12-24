import { useSupplierNames } from "@/hooks/useSupplierNames";
import { Fragment, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CargaLink, NotaLink } from "@/components/Consulta";
import { OcorrenciaBadge, useOcorrencias } from "@/components/Ocorrencias";
import { GerarCargaDialog } from "@/components/GerarCargaDialog";
import { PlanejarButton } from "@/components/Planning";
import { ReturnWeightButton } from "@/components/ReturnWeight";
import { NovaDevolucao } from "@/components/ReturnsWorkspace";
import { ConsultaFreteDialog } from "@/components/FreightConsultation";
import { useAuth } from "@/hooks/useAuth";
import { useClientAliases, usePedidoClientNames } from "@/hooks/useClientAliases";
import { returnsOptions } from "@/lib/returns-data";
import { canAddNotesToOutboundLoad } from "@/lib/load-lifecycle";
import { cityKey } from "@/lib/planning";
import { RomaneioFormDialog } from "@/components/RomaneioEdit";
import { BaixaEntregaButton } from "@/components/BaixaDiretaDialog";
import { BaixaAgrupadaDialog } from "@/components/BaixaAgrupadaDialog";
import { CanhotoButtons } from "@/components/Canhoto";
import { canEditRomaneio, finalizationIssues, returnIsPending, romaneioFinance, romaneioProgress, romaneioSituacao, ROMANEIO_STATUS_LABEL } from "@/lib/romaneio";
import { hojeTeresina } from "@/lib/deadline-rules";
import { parseNFeXml, type ParsedNFe } from "@/lib/xml-parser";
import { esc, openReport, totalRowHtml } from "@/lib/print-report";
import { PrintColumnsDialog, usePrintColumns } from "@/components/PrintColumns";

const ROMANEIO_PRINT_COLUMNS = [{ key: "nf", label: "Nota fiscal", w: 14 }, { key: "cliente", label: "Cliente", w: 40 }, { key: "cidade", label: "Cidade", w: 24 }, { key: "peso", label: "Peso (kg)", w: 12, right: true }, { key: "volumes", label: "Volumes", w: 10, right: true }];
import { NOTA_STATUS_LABEL, fmtBRL, fmtDate, fmtKg, fmtNum } from "@/lib/format";
import { toast } from "sonner";
import { AlertTriangle, Camera, CheckCircle2, ChevronDown, ChevronRight, ListChecks, PackagePlus, Calculator, Pencil, Printer, RotateCcw, Trash2, Upload, X } from "lucide-react";
import { Link } from "@tanstack/react-router";

const NOTE = "id,numero,cliente,cnpj_destinatario,cnpj_emissor,fornecedor,cidade,uf,peso,volumes,valor,status,recebida,carga_id,planejamento_id,romaneio_id,origem,cargas:carga_id(numero,status,situacao),planejamento:planejamento_id(numero)";
const d = (v: string | null | undefined) => (v ? fmtDate(v + "T12:00") : "");
const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
const chunks = <T,>(a: T[], n = 150) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const sum = (ns: any[], k: string) => ns.reduce((s, n) => s + Number(n[k] ?? 0), 0);
export const LEGACY = "sem-romaneio";

/** Romaneios with their pedidos, notes, returns, pending proofs and (finance roles only) current freight calculations. */
export function useRomaneios() {
  const { canFinance, canWrite } = useAuth();
  return useQuery({
    queryKey: ["romaneios", canFinance, canWrite],
    queryFn: async () => {
      const [r, p] = await Promise.all([
        supabase.from("romaneios").select("*").neq("status", "cancelado").order("data", { ascending: false }).order("numero", { ascending: false }),
        supabase.from("pedidos_fornecedor").select("id,numero_pedido,cliente,cnpj,cidade,peso,valor,status,romaneio_id").not("romaneio_id", "is", null),
      ]);
      if (r.error) throw r.error; if (p.error) throw p.error;
      const notas: any[] = [];
      for (let from = 0; ; from += 1000) {
        const q = await supabase.from("notas_fiscais").select(NOTE).or("romaneio_id.not.is.null,origem.eq.rancheiro").order("numero").range(from, from + 999);
        if (q.error) throw q.error;
        notas.push(...(q.data ?? []));
        if ((q.data ?? []).length < 1000) break;
      }
      const ids = notas.map((n) => n.id);
      const devolucoes: any[] = []; const pendentes = new Set<string>(); const financeiro: any[] = [];
      for (const c of chunks(ids)) {
        const [dv, cp, fi] = await Promise.all([
          canWrite ? supabase.from("devolucoes").select("id,controle,numero_nf,nota_origem_id,peso_devolvido,peso_origem,documental").in("nota_origem_id", c) : Promise.resolve({ data: [], error: null }),
          canWrite ? supabase.from("comprovantes").select("nota_id").in("nota_id", c).eq("status", "pendente") : Promise.resolve({ data: [], error: null }),
          canFinance ? supabase.from("financeiro").select("nota_fiscal_id,estado_frete,valor_manual,calculo:calculo_id(total,memoria)").in("nota_fiscal_id", c) : Promise.resolve({ data: [], error: null }),
        ]);
        if (dv.error) throw dv.error; if (cp.error) throw cp.error; if (fi.error) throw fi.error;
        devolucoes.push(...(dv.data ?? [])); (cp.data ?? []).forEach((x: any) => x.nota_id && pendentes.add(x.nota_id)); financeiro.push(...(fi.data ?? []));
      }
      return { romaneios: r.data ?? [], pedidos: p.data ?? [], notas, devolucoes, pendentes, financeiro };
    },
  });
}

export function RomaneiosArea({ finalizados }: { finalizados: boolean }) {
  const { canWrite, canFinance } = useAuth();
  const alias = useClientAliases();
  const supplierName = useSupplierNames();
  const occ = useOcorrencias();
  const { data, isPending } = useRomaneios();
  const [busca, setBusca] = useState(""); const [de, setDe] = useState(""); const [ate, setAte] = useState(""); const [sit, setSit] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [prep, setPrep] = useState<any>(null);
  const [openCarga, setOpenCarga] = useState(false);
  const [freteOpen, setFreteOpen] = useState(false);
  const openOcc = useMemo(() => new Set([...occ.entries()].filter(([, l]) => l.some((o: any) => o.status !== "resolvida")).map(([k]) => k)), [occ]);

  const linhas = useMemo(() => {
    if (!data) return [];
    const list = data.romaneios.filter((r: any) => (finalizados ? r.status === "finalizado" : r.status !== "finalizado")).map((r: any) => {
      const notas = data.notas.filter((n) => n.romaneio_id === r.id);
      return { ...r, notas, pedidos: data.pedidos.filter((p: any) => p.romaneio_id === r.id), situacao: romaneioSituacao(r.status, notas) };
    });
    const soltas = data.notas.filter((n) => !n.romaneio_id);
    if (!finalizados && soltas.length) list.push({ id: LEGACY, numero: "Sem romaneio", data: null, status: "faturado", observacoes: "Notas faturadas que ainda não foram colocadas em um romaneio. Use Dividir em romaneios para separar.", notas: soltas, pedidos: [], situacao: "Faturamentos anteriores" } as any);
    return list;
  }, [data, finalizados]);
  const situacoes = [...new Set(linhas.map((l: any) => l.situacao))].sort();
  const rows = linhas.filter((l: any) => {
    const t = busca.trim().toLowerCase();
    return (!sit || l.situacao === sit) && (!de || (l.data && l.data >= de)) && (!ate || (l.data && l.data <= ate))
      && (!t || [l.numero, l.observacoes, ...l.notas.flatMap((n: any) => [n.numero, n.cliente, alias(n.cliente, n.cnpj_destinatario), n.cidade])].some((v) => String(v ?? "").toLowerCase().includes(t)));
  });
  const selNotas = rows.filter((l: any) => sel.has(l.id)).flatMap((l: any) => l.notas);
  const toggle = (set: Set<string>, id: string) => { const s = new Set(set); if (s.has(id)) s.delete(id); else s.add(id); return s; };

  const printCols = usePrintColumns("romaneios", ROMANEIO_PRINT_COLUMNS);
  const askPrint = (list: any[]) => printCols.ask(() => imprimir(list));
  function imprimir(list: any[]) {
    const cols = ROMANEIO_PRINT_COLUMNS.filter((c) => printCols.selected.includes(c.key));
    const total = cols.reduce((a, c) => a + c.w, 0);
    const text = cols.filter((c) => !c.right).length;
    const value: Record<string, (n: any) => string> = { nf: (n) => String(n.numero ?? ""), cliente: (n) => alias(n.cliente, n.cnpj_destinatario), cidade: (n) => cityKey(n), peso: (n) => fmtNum(n.peso, 2), volumes: (n) => fmtNum(n.volumes) };
    const body = list.map((l) => `<h2>${l.id === LEGACY ? "Notas sem romaneio" : `ROMANEIO ${esc(l.numero)}`} — ${esc(supplierName(l.fornecedor || l.notas[0]?.fornecedor || "Rancheiro"))}${l.data ? ` — ${d(l.data)}` : ""}</h2>
      <p>Cidades: ${esc([...new Set(l.notas.map(cityKey))].join(", ") || "—")}</p>
      <table class="fixed"><colgroup>${cols.map((c) => `<col style="width:${((c.w / total) * 100).toFixed(2)}%">`).join("")}</colgroup>
      <thead><tr>${cols.map((c) => `<th${c.right ? ' class="r"' : ""}>${esc(c.label)}</th>`).join("")}</tr></thead><tbody>
      ${[...l.notas].sort((a: any, b: any) => cityKey(a).localeCompare(cityKey(b), "pt-BR") || String(a.cliente).localeCompare(String(b.cliente), "pt-BR")).map((n: any) => `<tr>${cols.map((c) => `<td${c.right ? ' class="r"' : ""}>${esc(value[c.key]!(n))}</td>`).join("")}</tr>`).join("")}
      ${totalRowHtml(`TOTAL — ${l.notas.length} nota(s)`, text, cols.filter((c) => c.right).map((c) => ({ label: c.label, value: c.key === "peso" ? fmtNum(sum(l.notas, "peso"), 2) : fmtNum(sum(l.notas, "volumes")) })))}</tbody></table>`).join("");
    if (!openReport("Relação de Romaneios — Rancheiro", [`${list.length} romaneio(s)`], body)) toast.error("Permita pop-ups para imprimir");
  }

  return <div>
    <div className="mb-2 flex flex-wrap items-end gap-2">
      <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Romaneio, NF, cliente ou cidade…" className="h-8 max-w-xs" />
      <div><Label className="text-[10px] block">De</Label><Input type="date" className="h-8 w-36" value={de} onChange={(e) => setDe(e.target.value)} /></div>
      <div><Label className="text-[10px] block">Até</Label><Input type="date" className="h-8 w-36" value={ate} onChange={(e) => setAte(e.target.value)} /></div>
      <select aria-label="Situação" className="h-8 rounded-md border bg-background px-2 text-sm" value={sit} onChange={(e) => setSit(e.target.value)}><option value="">Todas as situações</option>{situacoes.map((s) => <option key={s}>{s}</option>)}</select>
      {(busca || de || ate || sit) && <Button size="sm" variant="ghost" className="h-8" onClick={() => { setBusca(""); setDe(""); setAte(""); setSit(""); }}><X className="h-4 w-4 mr-1" />Limpar filtros</Button>}
      <PrintColumnsDialog cols={printCols} />
      <Button size="sm" variant="outline" className="h-8 ml-auto" disabled={!rows.length} onClick={() => askPrint(sel.size ? rows.filter((l: any) => sel.has(l.id)) : rows.filter((l: any) => l.notas.length))}><Printer className="h-4 w-4 mr-1" />Imprimir relação{sel.size ? ` (${sel.size})` : ""}</Button>
    </div>
    {sel.size > 0 && <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border bg-accent/40 px-3 py-2 text-sm">
      <b>{sel.size} romaneio(s)</b><span>{selNotas.length} nota(s)</span><span>Peso <b>{fmtKg(sum(selNotas, "peso"))}</b></span><span>Volumes <b>{fmtNum(sum(selNotas, "volumes"))}</b></span>
      <div className="ml-auto flex flex-wrap gap-2">
        {canFinance && <Button size="sm" variant="outline" className="h-8" onClick={() => setFreteOpen(true)}><Calculator className="h-3.5 w-3.5 mr-1" />Consultar frete</Button>}
        {canWrite && !finalizados && <><Button size="sm" className="h-8" disabled={!canAddNotesToOutboundLoad(selNotas) || selNotas.some((n: any) => !n.recebida)} title="Romaneio completo: todas as notas disponíveis fisicamente e sem carga; a nota em planejamento sai dele ao entrar na carga" onClick={() => setOpenCarga(true)}><PackagePlus className="h-3.5 w-3.5 mr-1" />Adicionar à carga</Button>
          <PlanejarButton notas={selNotas} onDone={() => setSel(new Set())} /></>}
        <Button size="sm" variant="ghost" className="h-8" onClick={() => setSel(new Set())}><X className="h-3.5 w-3.5 mr-1" />Limpar</Button>
      </div>
    </div>}
    <div className="bg-card border rounded-md overflow-auto max-h-[calc(100vh-290px)]">
      <table className="table-erp">
        <thead><tr><th className="w-8" /><th className="w-8" /><th>Romaneio</th><th>Data</th><th className="text-right">Pedidos</th><th className="text-right">NFs</th><th className="text-right">Cidades</th><th className="text-right">Peso</th><th className="text-right">Volumes</th><th>Situação</th><th>Entregas</th><th>Planejamento</th><th>Carga</th><th /></tr></thead>
        <tbody>
          {rows.map((l: any) => { const isOpen = open.has(l.id); const prog = romaneioProgress(l.notas, data!.pendentes, openOcc, data!.devolucoes.filter((x) => l.notas.some((n: any) => n.id === x.nota_origem_id)));
            const planos = [...new Map(l.notas.filter((n: any) => n.planejamento).map((n: any) => [n.planejamento_id, n.planejamento.numero])).entries()] as [string, string][];
            const cargas = [...new Map(l.notas.filter((n: any) => n.cargas?.numero).map((n: any) => [n.carga_id, n.cargas.numero])).entries()] as [string, number][];
            return <Fragment key={l.id}>
              <tr className={`${isOpen ? "bg-accent/40" : ""} ${l.status === "preparacao" ? "" : "cursor-pointer"}`} onClick={() => l.status !== "preparacao" && setOpen(toggle(open, l.id))}>
                <td onClick={(e) => e.stopPropagation()}>{l.status !== "preparacao" && l.notas.length > 0 && <Checkbox aria-label={`Selecionar romaneio ${l.numero}`} checked={sel.has(l.id)} onCheckedChange={() => setSel(toggle(sel, l.id))} />}</td>
                <td>{l.status !== "preparacao" && <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`${isOpen ? "Recolher" : "Expandir"} romaneio ${l.numero}`}>{isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</Button>}</td>
                <td className="font-mono font-semibold">{l.numero}</td><td>{d(l.data) || "—"}</td>
                <td className="text-right">{l.pedidos.length || "—"}</td><td className="text-right">{l.notas.length}</td><td className="text-right">{new Set(l.notas.map(cityKey)).size}</td>
                <td className="text-right">{fmtKg(sum(l.notas, "peso"))}</td><td className="text-right">{fmtNum(sum(l.notas, "volumes"))}</td>
                <td className={l.status === "preparacao" ? "text-warning-tint-foreground font-medium" : l.status === "finalizado" ? "text-success-ink" : ""}>{l.status === "preparacao" ? "Em preparação — não faturado" : l.situacao}</td>
                <td>{l.status === "preparacao" ? "—" : `${prog.entregues}/${prog.total}`}{prog.comOcorrencia > 0 && <AlertTriangle className="inline h-3.5 w-3.5 ml-1 text-warning-tint-foreground" aria-label="Há ocorrência em aberto" />}</td>
                <td onClick={(e) => e.stopPropagation()}>{planos.length ? planos.map(([id, num]) => <Link key={id} to="/cargas" search={{ aba: "planejamentos", p: id }} className="mr-1 underline decoration-dotted">Plan. {num}</Link>) : "—"}</td>
                <td onClick={(e) => e.stopPropagation()}>{cargas.length ? <span className="inline-flex flex-wrap gap-1">{cargas.map(([id, num]) => <CargaLink key={id} id={id} numero={num} />)}</span> : "—"}</td>
                <td className="whitespace-nowrap" onClick={(e) => e.stopPropagation()}>{l.status === "preparacao" && canWrite && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setPrep(l)}>Continuar preparação</Button>}</td>
              </tr>
              {isOpen && <tr><td colSpan={14} className="!p-0"><RomaneioDetail romaneio={l} data={data!} prog={prog} alias={alias} onPrint={() => askPrint([l])} /></td></tr>}
            </Fragment>; })}
          {!rows.length && <tr><td colSpan={14} className="text-center text-muted-foreground py-8">{isPending ? "Carregando…" : finalizados ? "Nenhum romaneio finalizado." : "Nenhum romaneio. Use Novo romaneio, ou organize as notas faturadas na aba Faturamento."}</td></tr>}
        </tbody>
      </table>
    </div>
    {prep && <RomaneioPrepDialog romaneio={prep} pedidos={prep.pedidos} onClose={() => setPrep(null)} />}
    <GerarCargaDialog open={openCarga} onOpenChange={(o) => { setOpenCarga(o); if (!o) setSel(new Set()); }} notaIds={selNotas.map((n: any) => n.id)} />
    <ConsultaFreteDialog open={freteOpen} onOpenChange={setFreteOpen} notes={selNotas} title="Consulta de Frete — Romaneios do Rancheiro" />
  </div>;
}

function RomaneioDetail({ romaneio, data, prog, alias, onPrint }: { romaneio: any; data: NonNullable<ReturnType<typeof useRomaneios>["data"]>; prog: ReturnType<typeof romaneioProgress>; alias: (c: string, cnpj: string | null) => string; onPrint: () => void }) {
  const { canWrite, canFinance, user } = useAuth();
  const qc = useQueryClient();
  const [devOpen, setDevOpen] = useState(false);
  const [baixaOpen, setBaixaOpen] = useState(false);
  const [verFin, setVerFin] = useState(false);
  const [editar, setEditar] = useState(false);
  const editavel = canWrite && romaneio.id !== LEGACY && canEditRomaneio(romaneio.status);
  const excluir = useMutation({
    mutationFn: async () => { const r = await supabase.rpc("romaneio_cancelar", { _id: romaneio.id }); if (r.error) throw new Error(r.error.message); },
    onSuccess: () => { toast.success(`Romaneio ${romaneio.numero} excluído`); qc.invalidateQueries(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const notas: any[] = romaneio.notas;
  const notaIds = useMemo(() => notas.map((n) => n.id as string), [notas]);
  // Approved receipt photo of each note (latest), so the photo stays visible inside the romaneio.
  const { data: canhotos = new Map<string, any>() } = useQuery({
    queryKey: ["romaneio-canhotos", notaIds], enabled: canWrite && notaIds.length > 0,
    queryFn: async () => {
      const map = new Map<string, any>();
      for (const c of chunks(notaIds)) {
        const q = await supabase.from("comprovantes").select("id,nota_id,storage_path,canhoto_foto_versoes(versao,storage_path),revisado_em").in("nota_id", c).eq("status", "aprovado").eq("tipo_documento", "canhoto").order("revisado_em", { ascending: false });
        if (q.error) throw q.error;
        for (const x of q.data ?? []) if (x.nota_id && !map.has(x.nota_id)) map.set(x.nota_id, x);
      }
      return map;
    },
  });
  const devs = data.devolucoes.filter((x) => notas.some((n) => n.id === x.nota_origem_id));
  const fin = romaneioFinance(notas, data.financeiro.map((f: any) => ({ nota_fiscal_id: f.nota_fiscal_id, valor_manual: f.valor_manual, calculo: Array.isArray(f.calculo) ? f.calculo[0] ?? null : f.calculo })), devs);
  const issues = finalizationIssues(prog, devs, canFinance ? fin.pendentes : 0);
  const finalizar = useMutation({
    mutationFn: async () => { const r = await supabase.rpc("romaneio_finalizar", { _id: romaneio.id }); if (r.error) throw new Error(r.error.message); },
    onSuccess: () => { toast.success(`Romaneio ${romaneio.numero} finalizado`); qc.invalidateQueries(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const kv = (k: string, v: React.ReactNode, cls = "") => <div className={`rounded-md border bg-card px-2 py-1 ${cls}`}><div className="text-[10px] uppercase text-muted-foreground">{k}</div><div className="font-semibold">{v}</div></div>;
  return <div className="p-3 bg-muted/40 space-y-3 text-sm">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span>Notas: <b>{prog.total}</b></span><span className="text-success-ink">Entregues: <b>{prog.entregues}</b></span><span>Pendentes: <b>{prog.pendentes}</b></span>
      <span>Aguardando aprovação: <b>{prog.aguardandoAprovacao}</b></span><span>Com ocorrências: <b>{prog.comOcorrencia}</b></span><span>Com devoluções: <b>{prog.comDevolucao}</b></span>
      <div className="ml-auto flex flex-wrap gap-2">
        <Button size="sm" variant="outline" className="h-8" onClick={onPrint}><Printer className="h-3.5 w-3.5 mr-1" />Imprimir relação</Button>
        {editavel && <Button size="sm" variant="outline" className="h-8" onClick={() => setEditar(true)}><Pencil className="h-3.5 w-3.5 mr-1" />Editar romaneio</Button>}
        {canWrite && (editavel || romaneio.id === LEGACY) && <Link to="/pedidos-rancheiro" search={{ area: "faturamento", rom: romaneio.id }}><Button size="sm" variant="outline" className="h-8"><ListChecks className="h-3.5 w-3.5 mr-1" />{romaneio.id === LEGACY ? "Dividir em romaneios" : "Organizar notas"}</Button></Link>}
        {editavel && notas.length === 0 && <Button size="sm" variant="outline" className="h-8 text-destructive-ink" disabled={excluir.isPending} onClick={() => { if (window.confirm(`Excluir o romaneio ${romaneio.numero}? Ele está sem notas.`)) excluir.mutate(); }}><Trash2 className="h-3.5 w-3.5 mr-1" />Excluir romaneio</Button>}
        {canWrite && user && romaneio.id !== LEGACY && romaneio.status !== "finalizado" && <Button size="sm" variant="outline" className="h-8" disabled={!notas.some((n) => n.status !== "entregue")} title={notas.some((n) => n.status !== "entregue") ? "Anexar fotos com vários canhotos e dar baixa em várias notas de uma vez" : "Todas as notas já estão entregues"} onClick={() => setBaixaOpen(true)}><Camera className="h-3.5 w-3.5 mr-1" />Dar baixa agrupada</Button>}
        {canWrite && romaneio.id !== LEGACY && <Button size="sm" variant="outline" className="h-8" onClick={() => setDevOpen(true)}><RotateCcw className="h-3.5 w-3.5 mr-1" />Registrar Devolução</Button>}
        {canWrite && romaneio.status === "faturado" && romaneio.id !== LEGACY && <Button size="sm" className="h-8" disabled={finalizar.isPending || issues.bloqueios.length > 0 || notas.length === 0} title={issues.bloqueios.join(" • ") || (notas.length ? undefined : "Romaneio sem notas")}
          onClick={() => { if (window.confirm(`Finalizar o romaneio ${romaneio.numero}?${issues.avisos.length ? `\n\nAtenção:\n- ${issues.avisos.join("\n- ")}` : ""}\n\nA cobrança não precisa estar paga. O romaneio vai para Finalizados com toda a composição preservada.`)) finalizar.mutate(); }}><CheckCircle2 className="h-3.5 w-3.5 mr-1" />Finalizar Romaneio</Button>}
      </div>
    </div>
    {romaneio.status === "faturado" && romaneio.id !== LEGACY && (issues.bloqueios.length > 0 || issues.avisos.length > 0) && <ul className="rounded-md border border-warning/50 bg-warning/15 p-2 text-xs list-disc pl-6">
      {issues.bloqueios.map((b) => <li key={b}><b>Impede a finalização:</b> {b}</li>)}{issues.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}
    {romaneio.observacoes && <p className="text-xs text-muted-foreground">{romaneio.observacoes}</p>}
    <div className="border rounded-md bg-card overflow-auto"><table className="table-erp">
      <thead><tr><th>Nota fiscal</th><th>Cliente</th><th>Cidade</th><th className="text-right">Peso</th><th className="text-right">Volumes</th><th>Situação da entrega</th><th>Ocorrências</th><th>Devoluções</th>{canWrite && <th>Ação</th>}</tr></thead>
      <tbody>{notas.map((n) => { const ds = devs.filter((x) => x.nota_origem_id === n.id); return <tr key={n.id}>
        <td className="font-mono"><NotaLink id={n.id} numero={n.numero} /></td><td title={n.cliente}>{alias(n.cliente, n.cnpj_destinatario)}</td><td>{cityKey(n)}</td>
        <td className="text-right">{fmtKg(n.peso)}</td><td className="text-right">{fmtNum(n.volumes)}</td>
        <td>{!n.recebida ? "Aguardando disponibilidade física" : NOTA_STATUS_LABEL[n.status] ?? n.status}{data.pendentes.has(n.id) && n.status !== "entregue" ? " • canhoto aguardando aprovação" : ""}</td>
        <td><OcorrenciaBadge nota={n} /></td>
        <td>{ds.length ? <span className="inline-flex flex-wrap items-center gap-1">{ds.map((x) => <span key={x.id} className="inline-flex items-center gap-1">D{x.controle}{x.numero_nf ? ` (NF ${x.numero_nf})` : ""}{canWrite ? <ReturnWeightButton devolucao={x} /> : returnIsPending(x) ? " • peso pendente" : ` • ${fmtNum(Number(x.peso_devolvido), 2)} kg`}</span>)}</span> : "—"}</td>
        {canWrite && <td><div className="flex flex-wrap items-center gap-1"><BaixaEntregaButton nota={n} />{canhotos.get(n.id) && <CanhotoButtons canhoto={canhotos.get(n.id)} numero={n.numero} />}</div></td>}
      </tr>; })}{!notas.length && <tr><td colSpan={canWrite ? 9 : 8} className="text-muted-foreground">Sem notas.</td></tr>}</tbody></table></div>
    {canFinance && <div className="rounded-md border bg-card p-2">
      <div className="flex flex-wrap items-center gap-2 mb-2"><h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Resumo Financeiro do Romaneio</h4>
        {(fin.devolucoesPendentes > 0 || fin.pendentes > 0 || fin.desatualizadas > 0) && <span className="rounded border border-warning/50 bg-warning/15 px-1.5 text-xs"><AlertTriangle className="inline h-3 w-3 mr-1" />Cálculo ainda não consolidado{fin.devolucoesPendentes ? ` • ${fin.devolucoesPendentes} devolução(ões) sem peso conferido` : ""}{fin.desatualizadas ? ` • ${fin.desatualizadas} nota(s) com frete já fechado sem o ajuste da devolução` : ""}</span>}
        <Button size="sm" variant="ghost" className="h-7 text-xs ml-auto" onClick={() => setVerFin(!verFin)}>{verFin ? "Ocultar composição" : "Ver composição por nota"}</Button></div>
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {kv("Peso original total", fmtKg(fin.pesoOriginal))}{kv("Peso devolvido total", fmtKg(fin.pesoDevolvido))}{kv("Peso líquido para cobrança", fmtKg(fin.pesoLiquido))}
        {kv("Frete original previsto", fmtBRL(fin.freteOriginal))}{kv("Ajustes por devolução", fmtBRL(fin.ajustes))}{kv("Frete final do romaneio", fmtBRL(fin.freteFinal), "border-primary/40")}{kv("Notas com cálculo pendente", fin.pendentes)}
      </div>
      {verFin && <table className="table-erp mt-2"><thead><tr><th>NF</th><th className="text-right">Peso original</th><th className="text-right">Peso devolvido</th><th className="text-right">Peso líquido</th><th className="text-right">Frete original</th><th className="text-right">Ajuste</th><th className="text-right">Frete final</th></tr></thead>
        <tbody>{fin.linhas.map((x) => <tr key={x.id}><td className="font-mono"><NotaLink id={x.id} numero={x.numero} /></td><td className="text-right">{fmtKg(x.pesoOriginal)}</td><td className="text-right">{fmtKg(x.pesoDevolvido)}</td><td className="text-right">{fmtKg(x.pesoLiquido)}</td>
          <td className="text-right">{x.freteOriginal === null ? "Pendente" : fmtBRL(x.freteOriginal)}</td><td className="text-right">{x.ajuste === null ? "—" : fmtBRL(x.ajuste)}</td><td className="text-right">{x.freteFinal === null ? "Pendente" : fmtBRL(x.freteFinal)}{x.desatualizado && <span title="O cálculo guardado não reflete o peso devolvido atual" className="ml-1 text-warning-tint-foreground">*</span>}</td></tr>)}</tbody></table>}
      <p className="mt-1 text-[11px] text-muted-foreground">Soma dos fretes calculados nota a nota pela regra do fornecedor. Não é uma cobrança adicional: a cobrança continua sendo a das notas no Financeiro.</p>
    </div>}
    {devOpen && <DevolucaoRomaneioDialog romaneio={romaneio} devs={devs} alias={alias} onClose={() => setDevOpen(false)} />}
    {editar && <RomaneioFormDialog romaneio={romaneio} onClose={() => setEditar(false)} />}
    {baixaOpen && user && <BaixaAgrupadaDialog romaneio={romaneio} notaIds={notaIds} userId={user.id} alias={alias} onClose={() => setBaixaOpen(false)} />}
  </div>;
}

/** Returns of a romaneio reuse the Notas de Devolução module: same records, same creation form, plus the returned weight. */
function DevolucaoRomaneioDialog({ romaneio, devs, alias, onClose }: { romaneio: any; devs: any[]; alias: (c: string, cnpj: string | null) => string; onClose: () => void }) {
  const qc = useQueryClient();
  const supplierName = useSupplierNames();
  const { data } = useQuery(returnsOptions);
  const [nota, setNota] = useState<string>(romaneio.notas[0]?.id ?? "");
  const [nova, setNova] = useState(false);
  const [vinc, setVinc] = useState("");
  const origem = romaneio.notas.find((n: any) => n.id === nota);
  const soltas = (data?.returns ?? []).filter((r: any) => !r.nota_origem_id);
  async function vincular() {
    const r = await supabase.rpc("vincular_devolucao_nota", { _devolucao: vinc, _nota: nota });
    if (r.error) toast.error(r.error.message); else { toast.success("Devolução vinculada à nota de origem"); setVinc(""); qc.invalidateQueries(); }
  }
  if (nova && data && origem) return <NovaDevolucao data={data} initial={{ nota_origem_id: origem.id, fornecedor: origem.fornecedor ?? "", cliente: origem.cliente ?? "" }} close={() => { setNova(false); qc.invalidateQueries({ queryKey: ["romaneios"] }); }} />;
  const sel = "h-9 w-full rounded-md border bg-background px-2 text-sm";
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-w-2xl max-h-[90vh] overflow-auto">
    <DialogHeader><DialogTitle>Devoluções do romaneio {romaneio.numero}</DialogTitle>
      <DialogDescription>A devolução é a mesma do módulo Notas de Devolução: aparece na nota de origem, no romaneio, no estoque de devoluções e no cálculo do frete, sem cadastro duplicado.</DialogDescription></DialogHeader>
    <div className="space-y-1 text-sm">{devs.map((x) => <div key={x.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2"><b>D{x.controle}</b>{x.numero_nf ? `NF ${x.numero_nf}` : "sem NF"} · origem NF {romaneio.notas.find((n: any) => n.id === x.nota_origem_id)?.numero} · {x.documental === "pendente" ? "análise pendente" : "tratada"}<span className="ml-auto"><ReturnWeightButton devolucao={x} /></span></div>)}
      {!devs.length && <p className="text-muted-foreground">Nenhuma devolução registrada para as notas deste romaneio.</p>}</div>
    <div className="rounded-md border p-2 space-y-2">
      <div><Label className="text-[11px]">Nota fiscal de origem (do romaneio)</Label><select className={sel} value={nota} onChange={(e) => setNota(e.target.value)}>{romaneio.notas.map((n: any) => <option key={n.id} value={n.id}>NF {n.numero} · {alias(n.cliente, n.cnpj_destinatario)} · {cityKey(n)}</option>)}</select></div>
      <div className="flex flex-wrap gap-2 items-end">
        <Button disabled={!data || !origem} onClick={() => setNova(true)}>Cadastrar nova devolução</Button>
        <div className="flex-1 min-w-[220px]"><Label className="text-[11px]">Ou vincular devolução já cadastrada (sem nota de origem)</Label><select className={sel} value={vinc} onChange={(e) => setVinc(e.target.value)}><option value="">{soltas.length ? "Selecione…" : "Nenhuma devolução sem nota de origem"}</option>{soltas.map((r: any) => <option key={r.id} value={r.id}>D{r.controle} · {r.numero_nf || "sem NF"} · {supplierName(r.fornecedor) || "—"} · {r.cliente || "—"}</option>)}</select></div>
        <Button variant="outline" disabled={!vinc || !nota} onClick={vincular}>Vincular</Button>
      </div>
      <p className="text-xs text-muted-foreground">Depois de cadastrar, informe o peso devolvido (pelo XML da NF de devolução ou manualmente). Sem o peso conferido, a cobrança da nota fica bloqueada.</p>
    </div>
    <DialogFooter><Button variant="outline" onClick={onClose}>Fechar</Button></DialogFooter>
  </DialogContent></Dialog>;
}

type XmlNota = ParsedNFe & { arquivo: string; pedidosRef: string[]; grupo_importacao?: string | null; existente?: any };
function pedidoRefs(xml: string): string[] {
  const refs = new Set<string>();
  for (const m of xml.matchAll(/<(?:\w+:)?xPed>([^<]+)</g)) refs.add(m[1]!.trim());
  for (const m of xml.matchAll(/PEDIDO[S]?\s*(?:N[º°o.]*)?\s*[:\-]?\s*([0-9][0-9/\- ]{2,})/gi)) for (const p of m[1]!.split(/[\/\- ]+/)) if (p.length >= 3) refs.add(p.trim());
  return [...refs];
}

/** Romaneio preparation: number/date, pedidos, XMLs of the invoices issued outside the system, then "Confirmar Faturamento". Can be saved and resumed. */
export function RomaneioPrepDialog({ romaneio, pedidos: iniciais, onClose }: { romaneio: any | null; pedidos: any[]; onClose: (done: boolean) => void }) {
  const qc = useQueryClient();
  const clientName = usePedidoClientNames();
  const supplierName = useSupplierNames();
  const rasc = romaneio?.rascunho ?? {};
  const [id, setId] = useState<string | null>(romaneio?.id ?? null);
  const [numero, setNumero] = useState<string>(romaneio?.numero ?? "");
  const [data, setData] = useState<string>(romaneio?.data ?? hojeTeresina());
  const [obs, setObs] = useState<string>(romaneio?.observacoes ?? "");
  const [pedidos, setPedidos] = useState<any[]>(iniciais);
  const [notas, setNotas] = useState<XmlNota[]>(Array.isArray(rasc.notas) ? rasc.notas : []);
  const [links, setLinks] = useState<Record<string, Set<string>>>(() => { const l: Record<string, Set<string>> = {}; for (const v of Array.isArray(rasc.vinculos) ? rasc.vinculos : []) (l[v.chave] ??= new Set()).add(v.pedido); return l; });
  const [parciais, setParciais] = useState<Set<string>>(new Set(Array.isArray(rasc.parciais) ? rasc.parciais : []));
  const [erros, setErros] = useState<string[]>([]);
  const [fisico, setFisico] = useState(true);
  const [dataFisica, setDataFisica] = useState(hojeTeresina());
  const [busy, setBusy] = useState(false);
  const indivRef = useRef<HTMLInputElement>(null); const grupRef = useRef<HTMLInputElement>(null);
  const jaFaturados = pedidos.filter((p) => p.status === "faturado");
  const abertos = pedidos.filter((p) => p.status !== "faturado");
  const { data: existentes = [] } = useQuery({
    queryKey: ["romaneio-xml-existentes", notas.map((n) => n.chave_nfe).sort().join(",")], enabled: notas.length > 0,
    queryFn: async () => (await supabase.from("notas_fiscais").select("id,numero,chave_nfe,status,recebida,romaneio_id").in("chave_nfe", notas.map((n) => n.chave_nfe))).data ?? [],
  });
  const existente = (n: XmlNota) => existentes.find((e) => e.chave_nfe === n.chave_nfe);

  async function anexar(files: FileList, agrupado: boolean) {
    const novas: XmlNota[] = []; const errs: string[] = []; const grupos = new Map<string, string>();
    for (const f of Array.from(files)) {
      const txt = await f.text(); const p = parseNFeXml(txt);
      if ("error" in p) { errs.push(`${f.name}: ${p.error}`); continue; }
      if (notas.some((n) => n.chave_nfe === p.chave_nfe) || novas.some((n) => n.chave_nfe === p.chave_nfe)) { errs.push(`${f.name}: XML repetido neste romaneio`); continue; }
      const dest = digits(p.cnpj_destinatario);
      if (agrupado && dest && !grupos.has(dest)) grupos.set(dest, crypto.randomUUID());
      novas.push({ ...p, arquivo: f.name, pedidosRef: pedidoRefs(txt), grupo_importacao: agrupado && dest ? grupos.get(dest)! : null });
    }
    const l = { ...links };
    for (const n of novas) {
      const auto = abertos.filter((p) => n.pedidosRef.some((r) => r.replace(/^0+/, "") === String(p.numero_pedido).replace(/^0+/, ""))).map((p) => p.id);
      l[n.chave_nfe] = new Set(auto.length ? auto : abertos.length === 1 ? [abertos[0].id] : []);
    }
    setLinks(l); setNotas([...notas, ...novas]); setErros(errs);
  }
  const toggle = (chave: string, pid: string, on: boolean) => { const s = new Set(links[chave] ?? []); if (on) s.add(pid); else s.delete(pid); setLinks({ ...links, [chave]: s }); };
  const alertas = (n: XmlNota) => {
    const a: string[] = []; const e = existente(n);
    if (!/rancheiro/i.test(n.fornecedor)) a.push(`Emitente "${supplierName(n.fornecedor, n.cnpj_emissor)}" não parece ser o Rancheiro`);
    const ps = pedidos.filter((p) => links[n.chave_nfe]?.has(p.id));
    if (ps.some((p) => digits(p.cnpj) && digits(p.cnpj) !== digits(n.cnpj_destinatario))) a.push("CNPJ do destinatário diferente do pedido");
    if (ps.some((p) => p.cidade && p.cidade.toLowerCase() !== n.cidade.toLowerCase())) a.push("Cidade diferente do pedido");
    const vp = ps.reduce((s, p) => s + Number(p.valor), 0);
    if (ps.length && vp > 0 && Math.abs(vp - n.valor) / vp > 0.05) a.push(`Valor da NF ${fmtBRL(n.valor)} difere dos pedidos ${fmtBRL(vp)}`);
    if (e) a.push(e.romaneio_id && e.romaneio_id !== id ? "NF já pertence a outro romaneio — remova este XML" : `NF já cadastrada (${e.recebida ? e.status : "aguardando recebimento"}) — será apenas vinculada, sem duplicar`);
    if (!n.itens_xml.length) a.push("XML sem produtos");
    return a;
  };
  const semVinculo = notas.filter((n) => !(links[n.chave_nfe]?.size));
  const vinculados = new Set(Object.entries(links).filter(([k]) => notas.some((n) => n.chave_nfe === k)).flatMap(([, s]) => [...s]));
  const semNota = abertos.filter((p) => !vinculados.has(p.id));
  const emOutro = notas.some((n) => { const e = existente(n); return e?.romaneio_id && e.romaneio_id !== id; });

  async function salvar(): Promise<string> {
    const vinculos = notas.flatMap((n) => [...(links[n.chave_nfe] ?? [])].filter((pid) => pedidos.some((p) => p.id === pid)).map((pid) => ({ pedido: pid, chave: n.chave_nfe })));
    const rascunho = { notas: notas.map(({ existente: _e, ...n }) => n), vinculos, completos: [...vinculados].filter((pid) => !parciais.has(pid)), parciais: [...parciais] };
    const r = await supabase.rpc("romaneio_salvar", { _id: id as any, _dados: { numero, data, observacoes: obs, rascunho } as any, _pedidos: pedidos.map((p) => p.id) });
    if (r.error) throw new Error(r.error.message);
    setId(r.data as string);
    return r.data as string;
  }
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); } };
  const salvarPreparacao = () => run(async () => { await salvar(); toast.success(`Romaneio ${numero} salvo em preparação`); qc.invalidateQueries(); onClose(true); });
  const confirmar = () => run(async () => {
    const rid = await salvar();
    const r = await supabase.rpc("romaneio_confirmar_faturamento", { _id: rid, _disponivel: fisico, _data_fisica: (fisico ? dataFisica : null) as any });
    if (r.error) { qc.invalidateQueries(); throw new Error(r.error.message); }
    const x = r.data as any;
    toast.success(`Faturamento do romaneio ${numero} confirmado: ${x.notas} nota(s)${x.pedidos_sem_nota ? ` — ${x.pedidos_sem_nota} pedido(s) sem nota voltaram para Pedidos` : ""}${fisico ? "" : " — aguardando disponibilidade física"}`);
    qc.invalidateQueries(); onClose(true);
  });
  const podeConfirmar = (notas.length > 0 || jaFaturados.length > 0) && semVinculo.length === 0 && !emOutro && (!fisico || !!dataFisica);

  return <Dialog open onOpenChange={(o) => !o && !busy && onClose(false)}><DialogContent className="max-w-5xl max-h-[92vh] overflow-auto" onInteractOutside={(e) => e.preventDefault()}>
    <DialogHeader><DialogTitle>{id ? `Romaneio ${numero} — preparação` : "Gerar Romaneio"}</DialogTitle>
      <DialogDescription>As notas são emitidas fora do sistema. Aqui você monta o romaneio, importa os XMLs e confirma o faturamento. Pode salvar e continuar depois.</DialogDescription></DialogHeader>
    <div className="text-sm space-y-3">
      <div className="grid sm:grid-cols-[160px_170px_1fr] gap-2">
        <div><Label className="text-[11px]">Número do romaneio *</Label><Input value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="Número usado pelo Rancheiro" /></div>
        <div><Label className="text-[11px]">Data</Label><Input type="date" value={data} onChange={(e) => setData(e.target.value)} /></div>
        <div><Label className="text-[11px]">Observações</Label><Input value={obs} onChange={(e) => setObs(e.target.value)} /></div>
      </div>
      <div className="overflow-auto max-h-44 border rounded"><table className="table-erp"><thead><tr><th>Pedido</th><th>Cliente</th><th>CNPJ</th><th>Cidade</th><th className="text-right">Peso</th><th className="text-right">Valor</th><th>Faturamento</th><th /></tr></thead>
        <tbody>{pedidos.map((p) => <tr key={p.id}><td className="font-mono">{p.numero_pedido}</td><td>{clientName(p.cliente, p.cnpj)}</td><td>{p.cnpj}</td><td>{p.cidade}</td><td className="text-right">{fmtNum(p.peso, 2)}</td><td className="text-right">{fmtBRL(p.valor)}</td>
          <td>{p.status === "faturado" ? "Já faturado — notas entram no romaneio" : !vinculados.has(p.id) ? <span className="text-muted-foreground">Sem XML — não será faturado</span>
            : <label className="flex items-center gap-1"><Checkbox checked={!parciais.has(p.id)} onCheckedChange={(c) => { const s = new Set(parciais); if (c === true) s.delete(p.id); else s.add(p.id); setParciais(s); }} />{parciais.has(p.id) ? "Parcial" : "Completo"}</label>}</td>
          <td><Button size="sm" variant="ghost" className="h-6" aria-label={`Retirar pedido ${p.numero_pedido} do romaneio`} onClick={() => setPedidos(pedidos.filter((x) => x.id !== p.id))}><X className="h-3 w-3" /></Button></td></tr>)}
          {!pedidos.length && <tr><td colSpan={8} className="text-muted-foreground">Nenhum pedido neste romaneio.</td></tr>}</tbody></table></div>
      <input ref={indivRef} type="file" accept=".xml" multiple className="hidden" onChange={(e) => { if (e.target.files) anexar(e.target.files, false); e.target.value = ""; }} />
      <input ref={grupRef} type="file" accept=".xml" multiple className="hidden" onChange={(e) => { if (e.target.files) anexar(e.target.files, true); e.target.value = ""; }} />
      <div className="flex flex-wrap gap-2 items-center">
        <Button variant="outline" onClick={() => indivRef.current?.click()}><Upload className="h-4 w-4 mr-1" />Importar XMLs (individual)</Button>
        <Button variant="outline" onClick={() => grupRef.current?.click()}><Upload className="h-4 w-4 mr-1" />Importar XMLs agrupados por cliente</Button>
        <span className="text-xs text-muted-foreground">{notas.length} XML(s) neste romaneio • vários arquivos de uma vez</span>
      </div>
      {erros.length > 0 && <ul className="text-destructive-ink text-xs list-disc pl-5">{erros.map((e, i) => <li key={i}>{e}</li>)}</ul>}
      {notas.map((n) => { const a = alertas(n); return <div key={n.chave_nfe} className="border rounded-md p-2">
        <div className="flex flex-wrap justify-between gap-2"><b>NF {n.numero} • {n.cliente} • {n.cidade}/{n.uf}{n.grupo_importacao ? " • agrupada por cliente" : ""}</b>
          <Button size="sm" variant="ghost" className="h-6" aria-label={`Remover XML da NF ${n.numero}`} onClick={() => setNotas(notas.filter((x) => x.chave_nfe !== n.chave_nfe))}><X className="h-3 w-3" /></Button></div>
        <div className="text-xs text-muted-foreground">Chave {n.chave_nfe} • Emitente {supplierName(n.fornecedor, n.cnpj_emissor)} • CNPJ dest. {n.cnpj_destinatario} • Emissão {d(n.data_emissao)} • {fmtNum(n.peso, 2)} kg • {n.volumes} vol • {fmtBRL(n.valor)} • {n.itens_xml.length} produto(s){n.pedidosRef.length ? ` • Pedido no XML: ${n.pedidosRef.join(", ")}` : " • sem número de pedido no XML"}</div>
        <div className="mt-1 flex flex-wrap gap-3 text-xs"><span className="font-semibold">Vincular aos pedidos:</span>{abertos.map((p) => <label key={p.id} className="flex items-center gap-1"><Checkbox checked={links[n.chave_nfe]?.has(p.id) ?? false} onCheckedChange={(c) => toggle(n.chave_nfe, p.id, c === true)} />{p.numero_pedido}{digits(p.cnpj) && digits(p.cnpj) === digits(n.cnpj_destinatario) ? " (mesmo CNPJ)" : ""}</label>)}</div>
        {a.length > 0 && <ul className="mt-1 text-xs text-warning-tint-foreground bg-warning/15 rounded p-1 list-disc pl-5">{a.map((x) => <li key={x}>{x}</li>)}</ul>}
      </div>; })}
      <div className="border rounded-md p-2 space-y-2">
        <label className="flex items-center gap-2"><Checkbox checked={fisico} onCheckedChange={(c) => setFisico(c === true)} />As mercadorias estão disponíveis fisicamente na Transmerida</label>
        {fisico ? <div className="flex items-center gap-2"><Label>Data efetiva</Label><Input type="date" className="w-44" value={dataFisica} max={hojeTeresina()} onChange={(e) => setDataFisica(e.target.value)} /></div>
          : <p className="text-xs text-muted-foreground">O faturamento fica registrado e as notas aguardam a confirmação física antes de serem planejadas ou montadas.</p>}
      </div>
      {semVinculo.length > 0 && <p className="text-destructive-ink text-xs">{semVinculo.length} NF sem pedido vinculado — vincule manualmente ou remova o XML antes de confirmar.</p>}
      {semNota.length > 0 && <p className="text-xs text-muted-foreground">{semNota.length} pedido(s) ainda sem XML: ao confirmar, eles não são considerados faturados e voltam para a área Pedidos.</p>}
    </div>
    <DialogFooter><Button variant="outline" disabled={busy} onClick={() => onClose(false)}>Fechar</Button>
      {id && <Button variant="ghost" className="text-destructive-ink" disabled={busy} onClick={() => { if (window.confirm(`Cancelar o romaneio ${numero}? Os pedidos voltam para a área Pedidos.`)) run(async () => { const r = await supabase.rpc("romaneio_cancelar", { _id: id }); if (r.error) throw new Error(r.error.message); toast.success("Romaneio cancelado"); qc.invalidateQueries(); onClose(true); }); }}>Cancelar romaneio</Button>}
      <Button variant="outline" disabled={busy || !numero.trim()} onClick={salvarPreparacao}>Salvar preparação</Button>
      <Button disabled={busy || !numero.trim() || !podeConfirmar} onClick={confirmar}>{busy ? "Registrando…" : "Confirmar Faturamento"}</Button></DialogFooter>
  </DialogContent></Dialog>;
}
