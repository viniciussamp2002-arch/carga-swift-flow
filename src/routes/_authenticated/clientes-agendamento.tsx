import { pageHead } from "@/lib/page-head";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { DepositoTabs } from "@/components/DepositoTabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { onlyDigits } from "@/lib/agenda";
import { CLIENT_ROW_COLORS } from "@/lib/client-display";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/clientes-agendamento")({
  head: () => pageHead("Clientes", "Cadastro de clientes: apelido de exibição e necessidade de agendamento"),
  component: ClientesAgPage,
});

function ClientesAgPage() {
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const [cnpj, setCnpj] = useState(""); const [nome, setNome] = useState(""); const [apelido, setApelido] = useState(""); const [necessita, setNecessita] = useState(true); const [orient, setOrient] = useState(""); const [cor, setCor] = useState<string | null>(null);
  const { data: rows = [] } = useQuery({
    queryKey: ["clientes-ag"],
    queryFn: async () => (await supabase.from("clientes_agendamento").select("*").order("nome")).data ?? [],
  });
  const { data: sugestoes = [] } = useQuery({
    queryKey: ["clientes-xml"],
    queryFn: async () => {
      const { data } = await supabase.from("notas_fiscais").select("cliente, cnpj_destinatario").not("cnpj_destinatario", "is", null).limit(5000);
      const m = new Map<string, string>(); (data ?? []).forEach((d) => m.set(onlyDigits(d.cnpj_destinatario), d.cliente));
      return Array.from(m.entries()).map(([c, n]) => ({ cnpj: c, nome: n })).sort((a, b) => a.nome.localeCompare(b.nome));
    },
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["clientes-ag"] }); qc.invalidateQueries({ queryKey: ["clientes-alias"] }); qc.invalidateQueries({ queryKey: ["agendamentos"] }); qc.invalidateQueries({ queryKey: ["notas"] }); };
  const add = useMutation({
    mutationFn: async () => {
      const c = onlyDigits(cnpj);
      if (c.length !== 14 && c.length !== 11) throw new Error("Informe um CNPJ (14 dígitos) ou CPF válido");
      const { error } = await supabase.from("clientes_agendamento").insert({ cnpj: c, nome: nome.trim(), apelido: apelido.trim(), necessita_agendamento: necessita, observacoes: orient.trim() || null, cor: necessita ? cor : null });
      if (error) throw new Error(error.code === "23505" ? "Cliente já cadastrado" : error.message);
      // notas já no depósito desse cliente passam a ter vínculo de agendamento
      if (necessita) await supabase.from("notas_fiscais").update({ cnpj_destinatario: c }).eq("cnpj_destinatario", c).eq("recebida", true).in("status", ["disponivel", "separacao", "carregamento"]);
    },
    onSuccess: () => { toast.success("Cliente adicionado"); setCnpj(""); setNome(""); setApelido(""); setOrient(""); setCor(null); setNecessita(true); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });
  const toggle = async (r: any, v: boolean) => {
    const { error } = await supabase.from("clientes_agendamento").update({ necessita_agendamento: v }).eq("id", r.id);
    if (error) { toast.error(error.message); return; }
    // ao passar a exigir agendamento, as notas desse cliente ainda no depósito entram em Agendamentos
    if (v) await supabase.from("notas_fiscais").update({ cnpj_destinatario: r.cnpj }).eq("cnpj_destinatario", r.cnpj).eq("recebida", true).in("status", ["disponivel", "separacao", "carregamento"]);
    refresh();
  };
  const setField = async (r: any, campo: "apelido" | "observacoes", valor: string) => { if (valor === (r[campo] ?? "")) return; const { error } = await supabase.from("clientes_agendamento").update(campo === "apelido" ? { apelido: valor.trim() } : { observacoes: valor.trim() }).eq("id", r.id); if (error) toast.error(error.message); else refresh(); };
  const setColor = async (r: any, v: string | null) => { if (v === (r.cor ?? null)) return; const { error } = await supabase.from("clientes_agendamento").update({ cor: v }).eq("id", r.id); if (error) toast.error(error.message); else refresh(); };
  const del = async (r: any) => { const { error } = await supabase.from("clientes_agendamento").delete().eq("id", r.id); if (error) toast.error(error.message); refresh(); };
  const fmtC = (c: string) => c.length === 14 ? c.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5") : c;

  return (
    <div>
      <DepositoTabs />
      <PageHeader title="Clientes" subtitle="Identificação pelo CNPJ do destinatário no XML. O apelido muda só o nome exibido; somente clientes marcados com agendamento entram em Agendamentos." />
      {isAdmin ? (
        <div className="mb-3 flex flex-wrap gap-2 items-end bg-card border rounded-md p-3">
          <div><div className="text-[11px] mb-1">Cliente dos XMLs importados</div>
            <select className="h-9 border rounded px-2 bg-background max-w-xs" value="" onChange={(e) => { const s = sugestoes.find((x) => x.cnpj === e.target.value); if (s) { setCnpj(s.cnpj); setNome(s.nome); } }}>
              <option value="">Escolher…</option>{sugestoes.map((s) => <option key={s.cnpj} value={s.cnpj}>{s.nome} — {fmtC(s.cnpj)}</option>)}
            </select></div>
          <div><div className="text-[11px] mb-1">CNPJ*</div><Input className="h-9 w-48" value={cnpj} onChange={(e) => setCnpj(e.target.value)} /></div>
          <div className="flex-1 min-w-[200px]"><div className="text-[11px] mb-1">Razão social</div><Input className="h-9" value={nome} onChange={(e) => setNome(e.target.value)} /></div>
          <div><div className="text-[11px] mb-1">Apelido</div><Input aria-label="Apelido" className="h-9 w-48" value={apelido} onChange={e => setApelido(e.target.value)} /></div>
          <div><div className="text-[11px] mb-1">Necessita de agendamento?</div><select aria-label="Necessita de agendamento?" className="h-9 border rounded px-2 bg-background" value={necessita ? "sim" : "nao"} onChange={e => setNecessita(e.target.value === "sim")}><option value="sim">Sim</option><option value="nao">Não</option></select></div>
          {necessita && <div className="min-w-[200px]"><div className="text-[11px] mb-1">Orientações de agendamento</div><Input aria-label="Orientações de agendamento" className="h-9" value={orient} onChange={e => setOrient(e.target.value)} /></div>}
          {necessita && <div><div className="text-[11px] mb-1">Cor da linha em Agendamentos</div><div className="h-9 flex items-center"><ColorPicker value={cor} onChange={setCor} name="novo cliente" /></div></div>}
          <Button className="h-9" disabled={add.isPending || !cnpj} onClick={() => add.mutate()}><Plus className="h-4 w-4 mr-1" />Adicionar</Button>
        </div>
      ) : <p className="mb-3 text-sm text-muted-foreground">Somente administradores podem alterar esta lista.</p>}
      <div className="bg-card border rounded-md overflow-auto">
        <table className="table-erp">
          <thead><tr><th>Razão social</th><th>Apelido / nome de exibição</th><th>CNPJ</th><th>Necessita de agendamento?</th><th>Cor da linha</th><th>Orientações de agendamento</th><th></th></tr></thead>
          <tbody>
            {rows.map((r: any) => <tr key={r.id}><td className="font-semibold">{r.nome || "—"}</td><td><Input aria-label={`Apelido de ${r.nome}`} disabled={!isAdmin} defaultValue={r.apelido ?? ""} key={r.apelido} onBlur={e => setField(r, "apelido", e.target.value)} /></td><td className="font-mono">{fmtC(r.cnpj)}</td>
              <td><label className="flex items-center gap-2"><Switch aria-label={`Agendamento de ${r.nome}`} checked={r.necessita_agendamento} disabled={!isAdmin} onCheckedChange={(v) => toggle(r, v)} />{r.necessita_agendamento ? "Sim" : "Não"}</label></td>
              <td><ColorPicker value={r.necessita_agendamento ? r.cor ?? null : null} onChange={(v) => setColor(r, v)} disabled={!isAdmin || !r.necessita_agendamento} name={r.nome} /></td>
              <td><Input aria-label={`Orientações de ${r.nome}`} disabled={!isAdmin || !r.necessita_agendamento} defaultValue={r.observacoes ?? ""} key={r.observacoes ?? ""} onBlur={e => setField(r, "observacoes", e.target.value)} /></td>
              <td>{isAdmin && <button onClick={() => del(r)} className="text-destructive-ink"><Trash2 className="h-4 w-4" /></button>}</td></tr>)}
            {rows.length === 0 && <tr><td colSpan={7} className="text-center text-muted-foreground py-8">Nenhum cliente cadastrado</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ColorPicker({ value, onChange, disabled, name }: { value: string | null; onChange: (v: string | null) => void; disabled?: boolean; name: string }) {
  const opts: { key: string | null; label: string }[] = [{ key: null, label: "Sem cor" }, ...CLIENT_ROW_COLORS];
  return <div role="radiogroup" aria-label={`Cor da linha de ${name}`} className={`inline-flex gap-1.5 ${disabled ? "opacity-40" : ""}`}>
    {opts.map((o) => <button key={o.key ?? "none"} type="button" role="radio" aria-checked={value === o.key} aria-label={o.label} title={o.label} disabled={disabled} onClick={() => onChange(o.key)}
      className={`h-6 w-6 rounded-full border ${o.key ? `client-row-${o.key}` : "bg-background text-muted-foreground text-[10px] leading-none"} ${value === o.key ? "ring-2 ring-primary ring-offset-1 ring-offset-background" : ""}`}>{o.key ? "" : "—"}</button>)}
  </div>;
}
