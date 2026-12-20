import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, FileText, History, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { StatusBadge } from "@/components/StatusBadge";
import { fmtBRL, fmtNum } from "@/lib/format";
import { fmtDay, supersededIds, todayISO } from "@/lib/expiry";
import {
  MAINT_TYPES, TIRE_MOVE_LABEL, TIRE_POSITIONS, TIRE_SIT_CLASS, TIRE_SIT_LABEL, VEHICLE_KEY_DOCS, VEHICLE_KEY_LABEL,
  archiveFileUrl, docKey, docTypeLabel, parseDecimal, removeArchiveFile, tireMoves, uploadArchiveFile,
} from "@/lib/archive";
import { ExpiryBadge } from "./Expiry";
import { useArchiveDocs } from "./ArchiveDocs";
import { Field, ListState, ListToolbar, PickField, TextField, errorText, type ListFilters, type Option } from "./fields";

type Tire = Tables<"frota_pneus">;
type Maint = Tables<"frota_manutencoes">;
export type FleetVehicle = { id: string; placa: string; marca: string; modelo: string; situacao: string };

export function useFleetVehicles() {
  return useQuery({
    queryKey: ["frota", "veiculos"],
    queryFn: async (): Promise<FleetVehicle[]> => {
      const { data, error } = await supabase.from("veiculos").select("id,placa,marca,modelo,situacao").order("placa");
      if (error) throw error;
      return data ?? [];
    },
  });
}
function useTires() {
  return useQuery({
    queryKey: ["frota", "pneus"],
    queryFn: async (): Promise<Tire[]> => {
      const { data, error } = await supabase.from("frota_pneus").select("*").order("numero_fogo").limit(1000);
      if (error) throw error;
      return data ?? [];
    },
  });
}
function useMaintenance() {
  return useQuery({
    queryKey: ["frota", "manutencoes"],
    queryFn: async (): Promise<Maint[]> => {
      const { data, error } = await supabase.from("frota_manutencoes").select("*").order("data", { ascending: false }).order("created_at", { ascending: false }).limit(1000);
      if (error) throw error;
      return data ?? [];
    },
  });
}
export const vehicleOptions = (vehicles: FleetVehicle[]): Option[] => vehicles.map((v) => ({ value: v.id, label: v.placa }));
const numText = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n).replace(".", ","));

/* ---------- Painel por veículo ---------- */
export function FleetOverview({ vehicles }: { vehicles: FleetVehicle[] }) {
  const docs = useArchiveDocs("frota_documentos", "veiculo_id");
  const tires = useTires();
  const maint = useMaintenance();
  const year = todayISO().slice(0, 4);
  const rows = useMemo(() => {
    const d = docs.data ?? [];
    const old = supersededIds(d, (r) => docKey(r.veiculo_id ?? "", r.tipo, r.titulo));
    return vehicles.map((v) => {
      const mine = d.filter((r) => r.veiculo_id === v.id && !old.has(r.id));
      // The current document of each kind: the one with the latest validity, or the newest when none has a date.
      const current = (tipo: string) => mine.filter((r) => r.tipo === tipo).sort((a, b) => (b.validade ?? "").localeCompare(a.validade ?? "") || b.created_at.localeCompare(a.created_at))[0];
      const m = (maint.data ?? []).filter((r) => r.veiculo_id === v.id);
      return {
        v, docs: VEHICLE_KEY_DOCS.map((t) => ({ tipo: t, doc: current(t) })),
        pneus: (tires.data ?? []).filter((t) => t.veiculo_id === v.id && t.situacao === "em_uso").length,
        ano: m.filter((r) => r.data.startsWith(year)).reduce((s, r) => s + Number(r.valor), 0),
        total: m.reduce((s, r) => s + Number(r.valor), 0),
      };
    });
  }, [vehicles, docs.data, tires.data, maint.data, year]);
  const loading = docs.isLoading || tires.isLoading || maint.isLoading;
  const error = docs.isError || tires.isError || maint.isError;
  return (
    <div>
      <ListState loading={loading} error={error} empty={vehicles.length === 0} emptyText="Nenhum veículo cadastrado. Cadastre os veículos em Cadastros → Veículos." />
      {!loading && !error && vehicles.length > 0 && (
        <div className="overflow-x-auto rounded-md border bg-card">
          <table className="table-erp w-full">
            <thead><tr><th>Placa</th><th>Veículo</th>{VEHICLE_KEY_DOCS.map((t) => <th key={t}>{VEHICLE_KEY_LABEL[t]}</th>)}<th className="text-right">Pneus em uso</th><th className="text-right">Gasto em {year}</th><th className="text-right">Gasto total</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.v.id}>
                <td className="font-mono font-bold">{r.v.placa}</td>
                <td>{[r.v.marca, r.v.modelo].filter(Boolean).join(" ") || "—"}</td>
                {r.docs.map((d) => <td key={d.tipo}>{d.doc ? <ExpiryBadge validade={d.doc.validade} /> : <StatusBadge className="border-dashed border-border text-muted-foreground">Não arquivado</StatusBadge>}</td>)}
                <td className="text-right font-mono">{r.pneus}</td>
                <td className="text-right font-mono">{fmtBRL(r.ano)}</td>
                <td className="text-right font-mono">{fmtBRL(r.total)}</td>
              </tr>
            ))}</tbody>
            <tfoot><tr><td colSpan={2 + VEHICLE_KEY_DOCS.length}>Total de manutenções e compras</td><td className="text-right font-mono">{rows.reduce((s, r) => s + r.pneus, 0)}</td><td className="text-right font-mono">{fmtBRL(rows.reduce((s, r) => s + r.ano, 0))}</td><td className="text-right font-mono">{fmtBRL(rows.reduce((s, r) => s + r.total, 0))}</td></tr></tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

/* ---------- Pneus ---------- */
type TireForm = { id: string | null; numero_fogo: string; marca: string; modelo: string; medida: string; dot: string; data_compra: string; valor: string; fornecedor: string; nota_fiscal: string; sulco_mm: string; observacoes: string; veiculo: string; posicao: string; km: string };
type MoveForm = { tire: Tire; tipo: string; data: string; veiculo: string; posicao: string; km: string; sulco: string; valor: string; observacoes: string };

export function FleetTires({ vehicles, filters, onFilters }: { vehicles: FleetVehicle[]; filters: ListFilters; onFilters: (p: Partial<ListFilters>) => void }) {
  const qc = useQueryClient();
  const { data: tires = [], isLoading, isError } = useTires();
  const [form, setForm] = useState<TireForm | null>(null);
  const [move, setMove] = useState<MoveForm | null>(null);
  const [hist, setHist] = useState<Tire | null>(null);
  const [busy, setBusy] = useState(false);
  const plate = (id: string | null) => vehicles.find((v) => v.id === id)?.placa ?? "—";
  const vOpts = vehicleOptions(vehicles);

  const shown = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return tires.filter((t) => (!filters.sit || t.situacao === filters.sit) && (!filters.dono || t.veiculo_id === filters.dono)
      && (!q || [t.numero_fogo, t.marca, t.modelo, t.medida, t.dot, t.fornecedor, t.nota_fiscal].some((v) => v.toLowerCase().includes(q))));
  }, [tires, filters]);

  const blank = (): TireForm => ({ id: null, numero_fogo: "", marca: "", modelo: "", medida: "", dot: "", data_compra: "", valor: "", fornecedor: "", nota_fiscal: "", sulco_mm: "", observacoes: "", veiculo: "", posicao: "", km: "" });
  const edit = (t: Tire): TireForm => ({ ...blank(), id: t.id, numero_fogo: t.numero_fogo, marca: t.marca, modelo: t.modelo, medida: t.medida, dot: t.dot, data_compra: t.data_compra ?? "", valor: numText(t.valor), fornecedor: t.fornecedor, nota_fiscal: t.nota_fiscal, sulco_mm: numText(t.sulco_mm), observacoes: t.observacoes });
  const setF = (p: Partial<TireForm>) => setForm((f) => (f ? { ...f, ...p } : f));
  const setM = (p: Partial<MoveForm>) => setMove((m) => (m ? { ...m, ...p } : m));

  async function saveTire() {
    if (!form) return;
    if (!form.numero_fogo.trim()) { toast.error("Informe o número de fogo do pneu"); return; }
    if (!form.id && form.veiculo && !form.posicao) { toast.error("Escolha a posição do pneu no veículo"); return; }
    setBusy(true);
    try {
      const payload = { numero_fogo: form.numero_fogo.trim().toUpperCase(), marca: form.marca.trim(), modelo: form.modelo.trim(), medida: form.medida.trim(), dot: form.dot.trim(), data_compra: form.data_compra || null, valor: parseDecimal(form.valor), fornecedor: form.fornecedor.trim(), nota_fiscal: form.nota_fiscal.trim(), sulco_mm: parseDecimal(form.sulco_mm), observacoes: form.observacoes.trim() };
      if (form.id) {
        const { error } = await supabase.from("frota_pneus").update(payload).eq("id", form.id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from("frota_pneus").insert(payload).select("id").single();
        if (error) throw error.code === "23505" ? new Error("Já existe um pneu com esse número de fogo") : error;
        if (form.veiculo) {
          const mv = await supabase.from("frota_pneu_movimentos").insert({ pneu_id: data.id, tipo: "instalacao", veiculo_id: form.veiculo, posicao: form.posicao, km: parseDecimal(form.km), ...(form.data_compra ? { data: form.data_compra } : {}) });
          if (mv.error) { await qc.invalidateQueries({ queryKey: ["frota"] }); setForm(null); throw new Error(`Pneu cadastrado em estoque, mas não foi instalado: ${mv.error.message}`); }
        }
      }
      toast.success("Pneu salvo");
      await qc.invalidateQueries({ queryKey: ["frota"] });
      setForm(null);
    } catch (e) { toast.error(errorText(e, "Pneu não salvo")); } finally { setBusy(false); }
  }

  async function saveMove() {
    if (!move) return;
    if (!move.tipo) { toast.error("Escolha a movimentação"); return; }
    if (move.tipo === "instalacao" && (!move.veiculo || !move.posicao)) { toast.error("Informe o veículo e a posição"); return; }
    if (!move.data) { toast.error("Informe a data"); return; }
    setBusy(true);
    try {
      const { error } = await supabase.from("frota_pneu_movimentos").insert({
        pneu_id: move.tire.id, tipo: move.tipo, data: move.data, km: parseDecimal(move.km), sulco_mm: parseDecimal(move.sulco), valor: parseDecimal(move.valor), observacoes: move.observacoes.trim(),
        ...(move.tipo === "instalacao" ? { veiculo_id: move.veiculo, posicao: move.posicao } : {}),
      });
      if (error) throw error;
      toast.success("Movimentação registrada");
      await qc.invalidateQueries({ queryKey: ["frota"] });
      setMove(null);
    } catch (e) { toast.error(errorText(e, "Movimentação não registrada")); } finally { setBusy(false); }
  }

  return (
    <div>
      <ListToolbar filters={filters} onFilters={onFilters} searchLabel="Buscar pneu (fogo, marca, medida)"
        selects={[{ key: "sit", label: "Situação", options: Object.entries(TIRE_SIT_LABEL).map(([value, label]) => ({ value, label })) }, { key: "dono", label: "Veículo", options: vOpts }]}>
        <Button size="sm" onClick={() => setForm(blank())}><Plus className="mr-1 h-4 w-4" />Novo pneu</Button>
      </ListToolbar>
      <ListState loading={isLoading} error={isError} empty={shown.length === 0} emptyText={tires.length === 0 ? "Nenhum pneu cadastrado ainda." : "Nenhum pneu com esses filtros."} />
      {!isLoading && !isError && shown.length > 0 && (
        <div className="overflow-x-auto rounded-md border bg-card">
          <table className="table-erp w-full">
            <thead><tr><th>Nº de fogo</th><th>Marca / modelo</th><th>Medida</th><th>DOT</th><th>Situação</th><th>Veículo</th><th>Posição</th><th className="text-right">Sulco (mm)</th><th className="text-right">Recapagens</th><th>Compra</th><th>Fornecedor</th><th className="text-right">Valor</th><th className="text-right">Ações</th></tr></thead>
            <tbody>{shown.map((t) => (
              <tr key={t.id}>
                <td className="font-mono font-bold">{t.numero_fogo}</td>
                <td>{[t.marca, t.modelo].filter(Boolean).join(" ") || "—"}</td>
                <td>{t.medida || "—"}</td><td className="font-mono">{t.dot || "—"}</td>
                <td><StatusBadge className={TIRE_SIT_CLASS[t.situacao] ?? ""}>{TIRE_SIT_LABEL[t.situacao] ?? t.situacao}</StatusBadge></td>
                <td className="font-mono">{plate(t.veiculo_id)}</td><td>{t.posicao ?? "—"}</td>
                <td className="text-right font-mono">{t.sulco_mm === null ? "—" : fmtNum(Number(t.sulco_mm), 1)}</td>
                <td className="text-right font-mono">{t.recapagens}</td>
                <td className="font-mono">{fmtDay(t.data_compra)}</td><td>{t.fornecedor || "—"}</td>
                <td className="text-right font-mono">{t.valor === null ? "—" : fmtBRL(Number(t.valor))}</td>
                <td className="text-right">
                  {tireMoves(t.situacao).length > 0 && <Button size="sm" variant="ghost" className="h-8" onClick={() => setMove({ tire: t, tipo: tireMoves(t.situacao)[0] ?? "", data: todayISO(), veiculo: "", posicao: "", km: "", sulco: "", valor: "", observacoes: "" })}><ArrowLeftRight className="mr-1 h-3.5 w-3.5" />Movimentar</Button>}
                  <Button size="icon" variant="ghost" className="h-8 w-9" onClick={() => setHist(t)} aria-label={`Histórico do pneu ${t.numero_fogo}`} title="Histórico"><History className="h-3.5 w-3.5" /></Button>
                  <Button size="icon" variant="ghost" className="h-8 w-9" onClick={() => setForm(edit(t))} aria-label={`Editar pneu ${t.numero_fogo}`}><Pencil className="h-3.5 w-3.5" /></Button>
                </td>
              </tr>
            ))}</tbody>
            <tfoot><tr><td colSpan={11}>{shown.length} {shown.length === 1 ? "pneu" : "pneus"}</td><td className="text-right font-mono">{fmtBRL(shown.reduce((s, t) => s + Number(t.valor ?? 0), 0))}</td><td /></tr></tfoot>
          </table>
        </div>
      )}

      {form && (
        <Dialog open onOpenChange={(o) => { if (!o && !busy) setForm(null); }}>
          <DialogContent className="max-h-[92vh] max-w-2xl overflow-auto">
            <DialogHeader><DialogTitle>{form.id ? "Editar pneu" : "Novo pneu"}</DialogTitle><DialogDescription>O número de fogo identifica o pneu. A posição no veículo muda pela opção Movimentar, que guarda o histórico.</DialogDescription></DialogHeader>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <TextField id="pneu-fogo" label="Número de fogo *" value={form.numero_fogo} onChange={(v) => setF({ numero_fogo: v })} />
              <TextField id="pneu-marca" label="Marca" value={form.marca} onChange={(v) => setF({ marca: v })} />
              <TextField id="pneu-modelo" label="Modelo" value={form.modelo} onChange={(v) => setF({ modelo: v })} />
              <TextField id="pneu-medida" label="Medida" placeholder="295/80 R22.5" value={form.medida} onChange={(v) => setF({ medida: v })} />
              <TextField id="pneu-dot" label="DOT" value={form.dot} onChange={(v) => setF({ dot: v })} />
              <TextField id="pneu-sulco" label="Sulco (mm)" value={form.sulco_mm} onChange={(v) => setF({ sulco_mm: v })} />
              <TextField id="pneu-compra" label="Data da compra" type="date" value={form.data_compra} onChange={(v) => setF({ data_compra: v })} />
              <TextField id="pneu-valor" label="Valor (R$)" value={form.valor} onChange={(v) => setF({ valor: v })} />
              <TextField id="pneu-nf" label="Nota fiscal" value={form.nota_fiscal} onChange={(v) => setF({ nota_fiscal: v })} />
              <TextField id="pneu-fornecedor" label="Fornecedor" value={form.fornecedor} onChange={(v) => setF({ fornecedor: v })} className="sm:col-span-3" />
              {!form.id && <>
                <PickField id="pneu-veiculo" label="Já instalar no veículo (opcional)" value={form.veiculo} onChange={(v) => setF({ veiculo: v })} options={vOpts} placeholder="Fica em estoque" />
                <PickField id="pneu-posicao" label="Posição" value={form.posicao} onChange={(v) => setF({ posicao: v })} options={TIRE_POSITIONS.map((p) => ({ value: p, label: p }))} />
                <TextField id="pneu-km" label="Km do veículo" value={form.km} onChange={(v) => setF({ km: v })} />
              </>}
              <Field id="pneu-obs" label="Observações" className="sm:col-span-3"><Textarea id="pneu-obs" rows={2} value={form.observacoes} onChange={(e) => setF({ observacoes: e.target.value })} /></Field>
            </div>
            <DialogFooter><Button variant="outline" onClick={() => setForm(null)} disabled={busy}>Cancelar</Button><Button onClick={() => void saveTire()} disabled={busy}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Salvar</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {move && (
        <Dialog open onOpenChange={(o) => { if (!o && !busy) setMove(null); }}>
          <DialogContent className="max-w-xl">
            <DialogHeader><DialogTitle>Movimentar pneu {move.tire.numero_fogo}</DialogTitle><DialogDescription>Situação atual: {TIRE_SIT_LABEL[move.tire.situacao] ?? move.tire.situacao}{move.tire.veiculo_id ? ` · ${plate(move.tire.veiculo_id)} · ${move.tire.posicao ?? ""}` : ""}. Cada movimentação fica no histórico e não pode ser apagada.</DialogDescription></DialogHeader>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <PickField id="mov-tipo" label="Movimentação *" value={move.tipo} onChange={(v) => setM({ tipo: v })} options={tireMoves(move.tire.situacao).map((v) => ({ value: v, label: TIRE_MOVE_LABEL[v] ?? v }))} />
              <TextField id="mov-data" label="Data *" type="date" value={move.data} onChange={(v) => setM({ data: v })} />
              {move.tipo === "instalacao" && <>
                <PickField id="mov-veiculo" label="Veículo *" value={move.veiculo} onChange={(v) => setM({ veiculo: v })} options={vOpts} />
                <PickField id="mov-posicao" label="Posição *" value={move.posicao} onChange={(v) => setM({ posicao: v })} options={TIRE_POSITIONS.map((p) => ({ value: p, label: p }))} />
              </>}
              <TextField id="mov-km" label="Km do veículo" value={move.km} onChange={(v) => setM({ km: v })} />
              <TextField id="mov-sulco" label="Sulco medido (mm)" value={move.sulco} onChange={(v) => setM({ sulco: v })} />
              {(move.tipo === "recapagem" || move.tipo === "retorno_recapagem") && <TextField id="mov-valor" label="Custo da recapagem (R$)" value={move.valor} onChange={(v) => setM({ valor: v })} />}
              <Field id="mov-obs" label="Observações" className="sm:col-span-2"><Textarea id="mov-obs" rows={2} value={move.observacoes} onChange={(e) => setM({ observacoes: e.target.value })} /></Field>
            </div>
            <DialogFooter><Button variant="outline" onClick={() => setMove(null)} disabled={busy}>Cancelar</Button><Button onClick={() => void saveMove()} disabled={busy}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Registrar</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {hist && <TireHistory tire={hist} plate={plate} onClose={() => setHist(null)} />}
    </div>
  );
}

function TireHistory({ tire, plate, onClose }: { tire: Tire; plate: (id: string | null) => string; onClose: () => void }) {
  const { data = [], isLoading, isError } = useQuery({
    queryKey: ["frota", "pneu-movimentos", tire.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("frota_pneu_movimentos").select("*").eq("pneu_id", tire.id).order("data", { ascending: false }).order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-auto">
        <DialogHeader><DialogTitle>Histórico do pneu {tire.numero_fogo}</DialogTitle><DialogDescription>{[tire.marca, tire.modelo, tire.medida].filter(Boolean).join(" · ") || "Sem descrição"}</DialogDescription></DialogHeader>
        <ListState loading={isLoading} error={isError} empty={data.length === 0} emptyText="Este pneu ainda não teve movimentação." />
        {data.length > 0 && <div className="overflow-x-auto rounded-md border"><table className="table-erp w-full">
          <thead><tr><th>Data</th><th>Movimentação</th><th>Veículo</th><th>Posição</th><th className="text-right">Km</th><th className="text-right">Sulco</th><th className="text-right">Custo</th><th>Observações</th></tr></thead>
          <tbody>{data.map((m) => <tr key={m.id}><td className="font-mono">{fmtDay(m.data)}</td><td>{TIRE_MOVE_LABEL[m.tipo] ?? m.tipo}</td><td className="font-mono">{plate(m.veiculo_id)}</td><td>{m.posicao ?? "—"}</td><td className="text-right font-mono">{m.km === null ? "—" : fmtNum(Number(m.km))}</td><td className="text-right font-mono">{m.sulco_mm === null ? "—" : fmtNum(Number(m.sulco_mm), 1)}</td><td className="text-right font-mono">{m.valor === null ? "—" : fmtBRL(Number(m.valor))}</td><td>{m.observacoes || "—"}</td></tr>)}</tbody>
        </table></div>}
      </DialogContent>
    </Dialog>
  );
}

/* ---------- Manutenções e compras ---------- */
type MaintForm = { id: string | null; veiculo: string; data: string; tipo: string; descricao: string; fornecedor: string; nota_fiscal: string; km: string; valor: string; proxima_data: string; proxima_km: string; observacoes: string; oldPath: string | null; oldNome: string | null };

export function FleetMaintenance({ vehicles, filters, onFilters }: { vehicles: FleetVehicle[]; filters: ListFilters; onFilters: (p: Partial<ListFilters>) => void }) {
  const qc = useQueryClient();
  const { data: rows = [], isLoading, isError } = useMaintenance();
  const [form, setForm] = useState<MaintForm | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<Maint | null>(null);
  const plate = (id: string) => vehicles.find((v) => v.id === id)?.placa ?? "—";

  const shown = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return rows.filter((r) => (!filters.sit || r.tipo === filters.sit) && (!filters.dono || r.veiculo_id === filters.dono)
      && (!q || [r.descricao, r.fornecedor, r.nota_fiscal, r.observacoes, plate(r.veiculo_id)].some((v) => v.toLowerCase().includes(q))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, filters, vehicles]);

  const blank = (): MaintForm => ({ id: null, veiculo: filters.dono, data: todayISO(), tipo: "", descricao: "", fornecedor: "", nota_fiscal: "", km: "", valor: "", proxima_data: "", proxima_km: "", observacoes: "", oldPath: null, oldNome: null });
  const edit = (r: Maint): MaintForm => ({ id: r.id, veiculo: r.veiculo_id, data: r.data, tipo: r.tipo, descricao: r.descricao, fornecedor: r.fornecedor, nota_fiscal: r.nota_fiscal, km: numText(r.km), valor: numText(r.valor), proxima_data: r.proxima_data ?? "", proxima_km: numText(r.proxima_km), observacoes: r.observacoes, oldPath: r.arquivo_path, oldNome: r.arquivo_nome });
  const setF = (p: Partial<MaintForm>) => setForm((f) => (f ? { ...f, ...p } : f));

  async function save() {
    if (!form) return;
    const valor = parseDecimal(form.valor);
    const invalid = !form.veiculo ? "Escolha o veículo" : !form.data ? "Informe a data" : !form.tipo ? "Escolha o tipo" : !form.descricao.trim() ? "Descreva o serviço ou a compra" : valor === null || valor < 0 ? "Informe o valor" : form.proxima_data && form.proxima_data < form.data ? "A próxima data não pode ser anterior ao serviço" : "";
    if (invalid) { toast.error(invalid); return; }
    setBusy(true);
    let up: { path: string; nome: string } | null = null;
    try {
      up = file ? await uploadArchiveFile("frota", file) : null;
      const payload = { veiculo_id: form.veiculo, data: form.data, tipo: form.tipo, descricao: form.descricao.trim(), fornecedor: form.fornecedor.trim(), nota_fiscal: form.nota_fiscal.trim(), km: parseDecimal(form.km), valor: valor ?? 0, proxima_data: form.proxima_data || null, proxima_km: parseDecimal(form.proxima_km), observacoes: form.observacoes.trim(), ...(up ? { arquivo_path: up.path, arquivo_nome: up.nome } : {}) };
      const { error } = form.id ? await supabase.from("frota_manutencoes").update(payload).eq("id", form.id) : await supabase.from("frota_manutencoes").insert(payload);
      if (error) throw error;
      if (form.id && up && form.oldPath) await removeArchiveFile(form.oldPath);
      toast.success("Lançamento salvo");
      await qc.invalidateQueries({ queryKey: ["frota"] });
      setForm(null);
    } catch (e) {
      if (up) await removeArchiveFile(up.path);
      toast.error(errorText(e, "Lançamento não salvo"));
    } finally { setBusy(false); }
  }

  async function remove(r: Maint) {
    const { error } = await supabase.from("frota_manutencoes").delete().eq("id", r.id);
    if (error) { toast.error(errorText(error, "Lançamento não excluído")); return; }
    await removeArchiveFile(r.arquivo_path);
    toast.success("Lançamento excluído");
    await qc.invalidateQueries({ queryKey: ["frota"] });
  }
  async function open(r: Maint) {
    if (!r.arquivo_path) return;
    try { window.open(await archiveFileUrl(r.arquivo_path, r.arquivo_nome), "_blank", "noopener"); } catch (e) { toast.error(errorText(e, "Não foi possível abrir o arquivo")); }
  }

  return (
    <div>
      <ListToolbar filters={filters} onFilters={onFilters} searchLabel="Buscar serviço, peça ou fornecedor"
        selects={[{ key: "dono", label: "Veículo", options: vehicleOptions(vehicles) }, { key: "sit", label: "Tipo", options: MAINT_TYPES }]}>
        <Button size="sm" onClick={() => { setFile(null); setForm(blank()); }}><Plus className="mr-1 h-4 w-4" />Nova manutenção ou compra</Button>
      </ListToolbar>
      <ListState loading={isLoading} error={isError} empty={shown.length === 0} emptyText={rows.length === 0 ? "Nenhuma manutenção ou compra lançada ainda." : "Nenhum lançamento com esses filtros."} />
      {!isLoading && !isError && shown.length > 0 && (
        <div className="overflow-x-auto rounded-md border bg-card">
          <table className="table-erp w-full">
            <thead><tr><th>Data</th><th>Veículo</th><th>Tipo</th><th>Descrição</th><th>Fornecedor</th><th>Nota fiscal</th><th className="text-right">Km</th><th>Próxima</th><th>Comprovante</th><th className="text-right">Valor</th><th className="text-right">Ações</th></tr></thead>
            <tbody>{shown.map((r) => (
              <tr key={r.id}>
                <td className="font-mono">{fmtDay(r.data)}</td><td className="font-mono font-bold">{plate(r.veiculo_id)}</td>
                <td>{docTypeLabel(MAINT_TYPES, r.tipo)}</td><td title={r.observacoes || undefined}>{r.descricao}</td>
                <td>{r.fornecedor || "—"}</td><td className="font-mono">{r.nota_fiscal || "—"}</td>
                <td className="text-right font-mono">{r.km === null ? "—" : fmtNum(Number(r.km))}</td>
                <td className="font-mono">{r.proxima_data ? fmtDay(r.proxima_data) : r.proxima_km !== null ? `${fmtNum(Number(r.proxima_km))} km` : "—"}</td>
                <td>{r.arquivo_path ? <Button size="sm" variant="outline" className="h-8" onClick={() => void open(r)} title={r.arquivo_nome ?? "Abrir comprovante"}><FileText className="mr-1 h-3.5 w-3.5" />Abrir</Button> : <span className="text-xs text-muted-foreground">Sem arquivo</span>}</td>
                <td className="text-right font-mono">{fmtBRL(Number(r.valor))}</td>
                <td className="text-right">
                  <Button size="icon" variant="ghost" className="h-8 w-9" onClick={() => { setFile(null); setForm(edit(r)); }} aria-label={`Editar ${r.descricao}`}><Pencil className="h-3.5 w-3.5" /></Button>
                  <Button size="icon" variant="ghost" className="h-8 w-9 text-destructive-ink" onClick={() => setDel(r)} aria-label={`Excluir ${r.descricao}`}><Trash2 className="h-3.5 w-3.5" /></Button>
                </td>
              </tr>
            ))}</tbody>
            <tfoot><tr><td colSpan={9}>{shown.length} {shown.length === 1 ? "lançamento" : "lançamentos"}</td><td className="text-right font-mono">{fmtBRL(shown.reduce((s, r) => s + Number(r.valor), 0))}</td><td /></tr></tfoot>
          </table>
        </div>
      )}

      {form && (
        <Dialog open onOpenChange={(o) => { if (!o && !busy) setForm(null); }}>
          <DialogContent className="max-h-[92vh] max-w-2xl overflow-auto">
            <DialogHeader><DialogTitle>{form.id ? "Editar lançamento" : "Nova manutenção ou compra"}</DialogTitle><DialogDescription>Tudo o que foi feito ou comprado para o veículo. Com a próxima data preenchida, o sistema avisa 45, 30 e 15 dias antes.</DialogDescription></DialogHeader>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <PickField id="man-veiculo" label="Veículo *" value={form.veiculo} onChange={(v) => setF({ veiculo: v })} options={vehicleOptions(vehicles)} />
              <TextField id="man-data" label="Data *" type="date" value={form.data} onChange={(v) => setF({ data: v })} />
              <PickField id="man-tipo" label="Tipo *" value={form.tipo} onChange={(v) => setF({ tipo: v })} options={MAINT_TYPES} />
              <TextField id="man-descricao" label="Descrição do serviço ou da peça *" value={form.descricao} onChange={(v) => setF({ descricao: v })} className="sm:col-span-3" />
              <TextField id="man-fornecedor" label="Fornecedor / oficina" value={form.fornecedor} onChange={(v) => setF({ fornecedor: v })} className="sm:col-span-2" />
              <TextField id="man-nf" label="Nota fiscal" value={form.nota_fiscal} onChange={(v) => setF({ nota_fiscal: v })} />
              <TextField id="man-valor" label="Valor (R$) *" value={form.valor} onChange={(v) => setF({ valor: v })} />
              <TextField id="man-km" label="Km do veículo" value={form.km} onChange={(v) => setF({ km: v })} />
              <div className="hidden sm:block" />
              <TextField id="man-proxima" label="Próxima data prevista" type="date" value={form.proxima_data} onChange={(v) => setF({ proxima_data: v })} />
              <TextField id="man-proxkm" label="Próximo km previsto" value={form.proxima_km} onChange={(v) => setF({ proxima_km: v })} />
              <Field id="man-arquivo" label={form.oldNome ? `Comprovante (atual: ${form.oldNome})` : "Comprovante (nota, recibo ou foto)"} className="sm:col-span-3"><Input id="man-arquivo" type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
              <Field id="man-obs" label="Observações" className="sm:col-span-3"><Textarea id="man-obs" rows={2} value={form.observacoes} onChange={(e) => setF({ observacoes: e.target.value })} /></Field>
            </div>
            <DialogFooter><Button variant="outline" onClick={() => setForm(null)} disabled={busy}>Cancelar</Button><Button onClick={() => void save()} disabled={busy}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Salvar</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      <AlertDialog open={!!del} onOpenChange={(o) => { if (!o) setDel(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Excluir este lançamento?</AlertDialogTitle><AlertDialogDescription>{del ? `${del.descricao} · ${fmtBRL(Number(del.valor))}` : ""} sai do histórico de gastos do veículo. Esta ação não pode ser desfeita.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={() => { if (del) void remove(del); setDel(null); }}>Excluir</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
