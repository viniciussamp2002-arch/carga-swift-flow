import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { FilterTh } from "@/components/ColumnFilter";
import { CargaLink, NotaLink } from "@/components/Consulta";
import { LEGACY, useRomaneios } from "@/components/Romaneios";
import { MoverNotasDialog, RomaneioFormDialog } from "@/components/RomaneioEdit";
import { BaixaEntregaButton } from "@/components/BaixaDiretaDialog";
import { useAuth } from "@/hooks/useAuth";
import { useClientAliases } from "@/hooks/useClientAliases";
import { applyColumnFilters, cascadeOptions, hasActiveFilters, sortRows, type ColFilters, type ColSort } from "@/lib/column-filters";
import { cityKey } from "@/lib/planning";
import { ROMANEIO_STATUS_LABEL } from "@/lib/romaneio";
import { NOTA_STATUS_LABEL, fmtBRL, fmtKg, fmtNum } from "@/lib/format";
import { toast } from "sonner";
import { ArrowRightLeft, FilePlus2, Unlink, X } from "lucide-react";

const sum = (ns: any[], k: string) => ns.reduce((s, n) => s + Number(n[k] ?? 0), 0);

/** Every billed Rancheiro note with the romaneio it belongs to; here the office splits notes into romaneios, moves or removes them. */
export function FaturamentoArea({ rom, onRom }: { rom: string; onRom: (v: string) => void }) {
  const { canWrite } = useAuth();
  const alias = useClientAliases();
  const qc = useQueryClient();
  const { data, isPending } = useRomaneios();
  const [busca, setBusca] = useState("");
  const [cf, setCf] = useState<ColFilters>({});
  const [sort, setSort] = useState<ColSort>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [criar, setCriar] = useState(false);
  const [mover, setMover] = useState(false);
  const [busy, setBusy] = useState(false);

  const roms: any[] = data?.romaneios ?? [];
  const romById = useMemo(() => new Map(roms.map((r) => [r.id, r])), [roms]);
  const romDe = (n: any) => (n.romaneio_id ? romById.get(n.romaneio_id) : null);
  const travada = (n: any) => romDe(n)?.status === "finalizado";
  const get: Record<string, (n: any) => string> = {
    nf: (n) => String(n.numero), cliente: (n) => alias(n.cliente, n.cnpj_destinatario), cidade: (n) => cityKey(n),
    peso: (n) => fmtKg(n.peso), volumes: (n) => fmtNum(n.volumes), valor: (n) => fmtBRL(n.valor),
    situacao: (n) => (!n.recebida ? "Aguardando disponibilidade física" : NOTA_STATUS_LABEL[n.status] ?? n.status),
    romaneio: (n) => { const r = romDe(n); return r ? `${r.numero}${r.status === "finalizado" ? " (finalizado)" : ""}` : "Sem romaneio"; },
    carga: (n) => (n.cargas?.numero ? `#${n.cargas.numero}` : ""),
  };
  const numeric: Record<string, (n: any) => number> = { peso: (n) => Number(n.peso), volumes: (n) => Number(n.volumes), valor: (n) => Number(n.valor) };
  const base = useMemo(() => (data?.notas ?? []).filter((n: any) => (!rom || (rom === LEGACY ? !n.romaneio_id : n.romaneio_id === rom))
    && (!busca.trim() || Object.values(get).some((g) => g(n).toLowerCase().includes(busca.trim().toLowerCase())))), [data, rom, busca, romById]);
  const rows = useMemo(() => sortRows(applyColumnFilters(base, cf, get), sort, get, numeric), [base, cf, sort]);
  const selNotas = rows.filter((n: any) => sel.has(n.id));
  const semRomaneio = (data?.notas ?? []).filter((n: any) => !n.romaneio_id).length;
  const livres = rows.filter((n: any) => !travada(n));
  const th = (k: string, label: string, cls = "") => <FilterTh label={label} colKey={k} className={cls} options={() => cascadeOptions(base, cf, get, k)} filters={cf} setFilters={setCf} sort={sort} setSort={setSort} />;
  const pick = (id: string, on: boolean) => { const s = new Set(sel); if (on) s.add(id); else s.delete(id); setSel(s); };

  async function tirar() {
    const alvo = selNotas.filter((n: any) => n.romaneio_id);
    if (!window.confirm(`Tirar ${alvo.length} nota(s) do romaneio? Elas voltam para "Sem romaneio" e podem entrar em outro depois.`)) return;
    setBusy(true);
    const r = await supabase.rpc("romaneio_mover_notas", { _notas: alvo.map((n: any) => n.id), _destino: null as unknown as string });
    setBusy(false);
    if (r.error) return toast.error(r.error.message);
    toast.success(`${r.data} nota(s) retirada(s) do romaneio`); setSel(new Set()); qc.invalidateQueries();
  }

  return <div>
    <div className="mb-2 flex flex-wrap items-center gap-2">
      <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="NF, cliente, cidade ou romaneio…" className="h-8 max-w-xs" />
      <select aria-label="Filtrar por romaneio" className="h-8 rounded-md border bg-background px-2 text-sm" value={rom} onChange={(e) => { onRom(e.target.value); setSel(new Set()); }}>
        <option value="">Todas as notas faturadas</option><option value={LEGACY}>Sem romaneio ({semRomaneio})</option>
        {roms.filter((r) => r.status !== "preparacao").map((r) => <option key={r.id} value={r.id}>Romaneio {r.numero}{r.status === "finalizado" ? ` (${ROMANEIO_STATUS_LABEL["finalizado"]})` : ""}</option>)}</select>
      {(hasActiveFilters(cf) || sort || busca || rom) && <Button size="sm" variant="ghost" className="h-8" onClick={() => { setCf({}); setSort(null); setBusca(""); onRom(""); }}><X className="h-4 w-4 mr-1" />Limpar filtros</Button>}
      {canWrite && <Button size="sm" className="h-8 ml-auto" onClick={() => setCriar(true)}><FilePlus2 className="h-4 w-4 mr-1" />{selNotas.length ? `Criar romaneio com ${selNotas.length} nota(s)` : "Novo romaneio"}</Button>}
    </div>
    <div className="mb-2 flex flex-wrap gap-4 text-xs rounded-md border bg-card px-3 py-1.5">
      <span>Notas: <b>{rows.length}</b></span><span>Peso: <b>{fmtKg(sum(rows, "peso"))}</b></span><span>Volumes: <b>{fmtNum(sum(rows, "volumes"))}</b></span><span>Valor: <b>{fmtBRL(sum(rows, "valor"))}</b></span>
      <span>Sem romaneio: <b>{semRomaneio}</b></span>
    </div>
    {canWrite && selNotas.length > 0 && <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border bg-accent/40 px-3 py-2 text-sm">
      <b>{selNotas.length} nota(s) selecionada(s)</b><span>Peso <b>{fmtKg(sum(selNotas, "peso"))}</b></span><span>Volumes <b>{fmtNum(sum(selNotas, "volumes"))}</b></span><span>Valor <b>{fmtBRL(sum(selNotas, "valor"))}</b></span>
      <div className="ml-auto flex flex-wrap gap-2">
        <Button size="sm" variant="outline" className="h-8" disabled={busy} onClick={() => setMover(true)}><ArrowRightLeft className="h-3.5 w-3.5 mr-1" />Mover para romaneio</Button>
        <Button size="sm" variant="outline" className="h-8" disabled={busy || !selNotas.some((n: any) => n.romaneio_id)} onClick={tirar}><Unlink className="h-3.5 w-3.5 mr-1" />Tirar do romaneio</Button>
        <Button size="sm" variant="ghost" className="h-8" onClick={() => setSel(new Set())}><X className="h-3.5 w-3.5 mr-1" />Limpar</Button>
      </div>
    </div>}
    <div className="bg-card border rounded-md overflow-auto max-h-[calc(100vh-320px)]">
      <table className="table-erp">
        <thead><tr>
          <th className="w-8">{canWrite && <Checkbox aria-label="Selecionar todas as notas filtradas" checked={livres.length > 0 && livres.every((n: any) => sel.has(n.id))} onCheckedChange={(c) => setSel(c === true ? new Set(livres.map((n: any) => n.id)) : new Set())} />}</th>
          {th("nf", "Nota fiscal")}{th("cliente", "Cliente")}{th("cidade", "Cidade")}{th("peso", "Peso", "text-right")}{th("volumes", "Volumes", "text-right")}{th("valor", "Valor", "text-right")}{th("situacao", "Situação")}{th("romaneio", "Romaneio")}{th("carga", "Carga")}
          {canWrite && <th>Ação</th>}
        </tr></thead>
        <tbody>
          {rows.map((n: any) => <tr key={n.id} className={sel.has(n.id) ? "bg-accent/40" : ""}>
            <td>{canWrite && <Checkbox aria-label={`Selecionar NF ${n.numero}`} disabled={travada(n)} title={travada(n) ? "Romaneio finalizado: nota não pode ser movida" : undefined} checked={sel.has(n.id)} onCheckedChange={(c) => pick(n.id, c === true)} />}</td>
            <td className="font-mono"><NotaLink id={n.id} numero={n.numero} /></td><td title={n.cliente}>{get["cliente"]!(n)}</td><td>{cityKey(n)}</td>
            <td className="text-right">{fmtKg(n.peso)}</td><td className="text-right">{fmtNum(n.volumes)}</td><td className="text-right">{fmtBRL(n.valor)}</td>
            <td>{get["situacao"]!(n)}</td>
            <td className={n.romaneio_id ? "font-mono font-semibold" : "text-muted-foreground"}>{get["romaneio"]!(n)}</td>
            <td>{n.cargas?.numero ? <CargaLink id={n.carga_id} numero={n.cargas.numero} /> : "—"}</td>
            {canWrite && <td><BaixaEntregaButton nota={n} /></td>}
          </tr>)}
          {!rows.length && <tr><td colSpan={canWrite ? 11 : 10} className="text-center text-muted-foreground py-8">{isPending ? "Carregando…" : "Nenhuma nota faturada do Rancheiro com esses filtros."}</td></tr>}
        </tbody>
      </table>
    </div>
    {criar && <RomaneioFormDialog notas={selNotas} onClose={(ok) => { setCriar(false); if (ok) setSel(new Set()); }} />}
    {mover && <MoverNotasDialog notas={selNotas} romaneios={roms} onClose={(ok) => { setMover(false); if (ok) setSel(new Set()); }} />}
  </div>;
}
