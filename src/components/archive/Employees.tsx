import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderOpen, Loader2, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/StatusBadge";
import { fmtBRL, fmtDateTime } from "@/lib/format";
import { fmtDay } from "@/lib/expiry";
import { EMPLOYEE_DOC_TYPES, SALARY_TYPES, VINCULOS, docTypeLabel, parseDecimal } from "@/lib/archive";
import { ExpiryBadge } from "./Expiry";
import { ArchiveDocs } from "./ArchiveDocs";
import { Field, ListState, ListToolbar, PickField, TextField, errorText, type ListFilters } from "./fields";

type Employee = Tables<"funcionarios">;
type Form = {
  id: string | null; nome: string; cpf: string; rg: string; data_nascimento: string; telefone: string; email: string; endereco: string;
  cargo: string; setor: string; vinculo: string; admissao: string; demissao: string; ativo: boolean;
  salario: string; salario_tipo: string; salario_detalhes: string; beneficios: string; dia_pagamento: string; pix: string;
  cnh: string; cnh_categoria: string; cnh_validade: string; aso_tipo: string; aso_data: string; aso_validade: string; ferias_limite: string; observacoes: string;
};
const numText = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));

export function Employees({ filters, onFilters }: { filters: ListFilters; onFilters: (p: Partial<ListFilters>) => void }) {
  const qc = useQueryClient();
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: ["rh", "funcionarios"],
    queryFn: async (): Promise<Employee[]> => {
      const { data, error } = await supabase.from("funcionarios").select("*").order("nome").limit(1000);
      if (error) throw error;
      return data ?? [];
    },
  });
  const [form, setForm] = useState<Form | null>(null);
  const [docsOf, setDocsOf] = useState<Employee | null>(null);
  const [docFilters, setDocFilters] = useState<ListFilters>({ q: "", sit: "", dono: "" });
  const [busy, setBusy] = useState(false);
  // Active employees by default; "todos" and "desligados" are explicit choices.
  const sit = filters.sit || "ativos";

  const shown = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return rows.filter((r) => (sit === "todos" || (sit === "ativos" ? r.ativo : !r.ativo))
      && (!q || [r.nome, r.cpf, r.cargo, r.setor, r.vinculo, r.telefone].some((v) => v.toLowerCase().includes(q))));
  }, [rows, filters.q, sit]);
  const payroll = shown.filter((r) => r.ativo).reduce((s, r) => s + Number(r.salario ?? 0), 0);

  const blank = (): Form => ({ id: null, nome: "", cpf: "", rg: "", data_nascimento: "", telefone: "", email: "", endereco: "", cargo: "", setor: "", vinculo: "CLT", admissao: "", demissao: "", ativo: true, salario: "", salario_tipo: "mensal", salario_detalhes: "", beneficios: "", dia_pagamento: "", pix: "", cnh: "", cnh_categoria: "", cnh_validade: "", aso_tipo: "", aso_data: "", aso_validade: "", ferias_limite: "", observacoes: "" });
  const edit = (r: Employee): Form => ({
    id: r.id, nome: r.nome, cpf: r.cpf, rg: r.rg, data_nascimento: r.data_nascimento ?? "", telefone: r.telefone, email: r.email, endereco: r.endereco, cargo: r.cargo, setor: r.setor, vinculo: r.vinculo,
    admissao: r.admissao ?? "", demissao: r.demissao ?? "", ativo: r.ativo, salario: numText(r.salario), salario_tipo: r.salario_tipo, salario_detalhes: r.salario_detalhes, beneficios: r.beneficios,
    dia_pagamento: r.dia_pagamento === null ? "" : String(r.dia_pagamento), pix: r.pix, cnh: r.cnh, cnh_categoria: r.cnh_categoria, cnh_validade: r.cnh_validade ?? "", aso_tipo: r.aso_tipo, aso_data: r.aso_data ?? "", aso_validade: r.aso_validade ?? "", ferias_limite: r.ferias_limite ?? "", observacoes: r.observacoes,
  });
  const setF = (p: Partial<Form>) => setForm((f) => (f ? { ...f, ...p } : f));

  async function save() {
    if (!form) return;
    const salario = parseDecimal(form.salario);
    const dia = form.dia_pagamento.trim() ? Number(form.dia_pagamento) : null;
    const invalid = !form.nome.trim() ? "Informe o nome do funcionário" : form.salario.trim() && (salario === null || salario < 0) ? "Salário inválido" : dia !== null && (!Number.isInteger(dia) || dia < 1 || dia > 31) ? "Dia de pagamento deve ser entre 1 e 31" : form.admissao && form.demissao && form.demissao < form.admissao ? "O desligamento não pode ser anterior à admissão" : "";
    if (invalid) { toast.error(invalid); return; }
    setBusy(true);
    try {
      const payload = {
        nome: form.nome.trim(), cpf: form.cpf.trim(), rg: form.rg.trim(), data_nascimento: form.data_nascimento || null, telefone: form.telefone.trim(), email: form.email.trim(), endereco: form.endereco.trim(),
        cargo: form.cargo.trim(), setor: form.setor.trim(), vinculo: form.vinculo, admissao: form.admissao || null, demissao: form.demissao || null, ativo: form.ativo,
        salario, salario_tipo: form.salario_tipo, salario_detalhes: form.salario_detalhes.trim(), beneficios: form.beneficios.trim(), dia_pagamento: dia, pix: form.pix.trim(),
        cnh: form.cnh.trim(), cnh_categoria: form.cnh_categoria.trim().toUpperCase(), cnh_validade: form.cnh_validade || null, aso_tipo: form.aso_tipo, aso_data: form.aso_data || null, aso_validade: form.aso_validade || null,
        ferias_limite: form.ferias_limite || null, observacoes: form.observacoes.trim(),
      };
      const { error } = form.id ? await supabase.from("funcionarios").update(payload).eq("id", form.id) : await supabase.from("funcionarios").insert(payload);
      if (error) throw error;
      toast.success("Funcionário salvo");
      await qc.invalidateQueries({ queryKey: ["rh"] });
      setForm(null);
    } catch (e) { toast.error(errorText(e, "Funcionário não salvo")); } finally { setBusy(false); }
  }

  return (
    <div>
      <ListToolbar filters={{ ...filters, sit }} onFilters={(p) => onFilters("sit" in p ? { ...p, sit: p.sit || "todos" } : p)} searchLabel="Buscar funcionário (nome, cargo, CPF)"
        selects={[{ key: "sit", label: "Situação", options: [{ value: "ativos", label: "Ativos" }, { value: "desligados", label: "Desligados" }] }]}>
        <Button size="sm" onClick={() => setForm(blank())}><Plus className="mr-1 h-4 w-4" />Novo funcionário</Button>
      </ListToolbar>
      <ListState loading={isLoading} error={isError} empty={shown.length === 0} emptyText={rows.length === 0 ? "Nenhum funcionário cadastrado ainda." : "Nenhum funcionário com esses filtros."} />
      {!isLoading && !isError && shown.length > 0 && (
        <div className="overflow-x-auto rounded-md border bg-card">
          <table className="table-erp w-full">
            <thead><tr><th>Nome</th><th>Cargo</th><th>Setor</th><th>Vínculo</th><th>Admissão</th><th>Pagamento</th><th className="text-right">Salário</th><th>CNH</th><th>ASO</th><th>Férias até</th><th>Situação</th><th className="text-right">Ações</th></tr></thead>
            <tbody>{shown.map((r) => (
              <tr key={r.id}>
                <td className="font-semibold">{r.nome}</td><td>{r.cargo || "—"}</td><td>{r.setor || "—"}</td><td>{r.vinculo}</td>
                <td className="font-mono">{fmtDay(r.admissao)}</td>
                <td title={r.salario_detalhes || undefined}>{docTypeLabel(SALARY_TYPES, r.salario_tipo)}{r.dia_pagamento ? ` · dia ${r.dia_pagamento}` : ""}</td>
                <td className="text-right font-mono">{r.salario === null ? "—" : fmtBRL(Number(r.salario))}</td>
                <td>{r.cnh_validade ? <ExpiryBadge validade={r.cnh_validade} /> : "—"}</td>
                <td>{r.aso_validade ? <ExpiryBadge validade={r.aso_validade} /> : "—"}</td>
                <td>{r.ferias_limite ? <ExpiryBadge validade={r.ferias_limite} /> : "—"}</td>
                <td><StatusBadge className={r.ativo ? "bg-success/15 text-success-ink border-success/30" : "bg-muted text-muted-foreground border-border"}>{r.ativo ? "Ativo" : "Desligado"}</StatusBadge></td>
                <td className="text-right">
                  <Button size="sm" variant="ghost" className="h-8" onClick={() => { setDocFilters({ q: "", sit: "", dono: "" }); setDocsOf(r); }}><FolderOpen className="mr-1 h-3.5 w-3.5" />Documentos</Button>
                  <Button size="icon" variant="ghost" className="h-8 w-9" onClick={() => setForm(edit(r))} aria-label={`Editar ${r.nome}`}><Pencil className="h-3.5 w-3.5" /></Button>
                </td>
              </tr>
            ))}</tbody>
            <tfoot><tr><td colSpan={6}>{shown.length} {shown.length === 1 ? "funcionário" : "funcionários"} · total dos salários dos ativos</td><td className="text-right font-mono">{fmtBRL(payroll)}</td><td colSpan={5} /></tr></tfoot>
          </table>
        </div>
      )}

      {form && (
        <Dialog open onOpenChange={(o) => { if (!o && !busy) setForm(null); }}>
          <DialogContent className="max-h-[92vh] max-w-3xl overflow-auto">
            <DialogHeader><DialogTitle>{form.id ? "Editar funcionário" : "Novo funcionário"}</DialogTitle><DialogDescription>CNH, ASO e prazo de férias com data preenchida entram nos avisos de 45, 30 e 15 dias.</DialogDescription></DialogHeader>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Dados pessoais</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <TextField id="fun-nome" label="Nome completo *" value={form.nome} onChange={(v) => setF({ nome: v })} className="sm:col-span-2" />
              <TextField id="fun-nasc" label="Data de nascimento" type="date" value={form.data_nascimento} onChange={(v) => setF({ data_nascimento: v })} />
              <TextField id="fun-cpf" label="CPF" value={form.cpf} onChange={(v) => setF({ cpf: v })} />
              <TextField id="fun-rg" label="RG" value={form.rg} onChange={(v) => setF({ rg: v })} />
              <TextField id="fun-tel" label="Telefone" value={form.telefone} onChange={(v) => setF({ telefone: v })} />
              <TextField id="fun-email" label="E-mail" value={form.email} onChange={(v) => setF({ email: v })} />
              <TextField id="fun-end" label="Endereço" value={form.endereco} onChange={(v) => setF({ endereco: v })} className="sm:col-span-2" />
            </div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Contrato</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <TextField id="fun-cargo" label="Cargo / função" value={form.cargo} onChange={(v) => setF({ cargo: v })} />
              <TextField id="fun-setor" label="Setor" value={form.setor} onChange={(v) => setF({ setor: v })} />
              <PickField id="fun-vinculo" label="Vínculo" value={form.vinculo} onChange={(v) => setF({ vinculo: v })} options={VINCULOS.map((v) => ({ value: v, label: v }))} />
              <TextField id="fun-adm" label="Admissão" type="date" value={form.admissao} onChange={(v) => setF({ admissao: v })} />
              <TextField id="fun-dem" label="Desligamento" type="date" value={form.demissao} onChange={(v) => setF({ demissao: v, ...(v ? { ativo: false } : {}) })} />
              <div className="flex items-end gap-2 pb-2"><Checkbox id="fun-ativo" checked={form.ativo} onCheckedChange={(c) => setF({ ativo: c === true })} /><Label htmlFor="fun-ativo">Funcionário ativo</Label></div>
            </div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Remuneração</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <TextField id="fun-sal" label="Salário (R$)" value={form.salario} onChange={(v) => setF({ salario: v })} />
              <PickField id="fun-saltipo" label="Forma de pagamento" value={form.salario_tipo} onChange={(v) => setF({ salario_tipo: v })} options={SALARY_TYPES} />
              <TextField id="fun-dia" label="Dia do pagamento" value={form.dia_pagamento} onChange={(v) => setF({ dia_pagamento: v })} placeholder="5" />
              <TextField id="fun-saldet" label="Como é o salário (comissão, adicional, diária, etc.)" value={form.salario_detalhes} onChange={(v) => setF({ salario_detalhes: v })} className="sm:col-span-3" />
              <TextField id="fun-benef" label="Benefícios (vale-transporte, alimentação, plano)" value={form.beneficios} onChange={(v) => setF({ beneficios: v })} className="sm:col-span-2" />
              <TextField id="fun-pix" label="Chave Pix / conta" value={form.pix} onChange={(v) => setF({ pix: v })} />
            </div>
            {form.id && <SalaryHistory id={form.id} />}
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Habilitação, saúde e férias</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <TextField id="fun-cnh" label="Número da CNH" value={form.cnh} onChange={(v) => setF({ cnh: v })} />
              <TextField id="fun-cnhcat" label="Categoria" value={form.cnh_categoria} onChange={(v) => setF({ cnh_categoria: v })} />
              <TextField id="fun-cnhval" label="Validade da CNH" type="date" value={form.cnh_validade} onChange={(v) => setF({ cnh_validade: v })} />
              <PickField id="fun-asotipo" label="Último ASO" value={form.aso_tipo} onChange={(v) => setF({ aso_tipo: v })} options={["Admissional", "Periódico", "Retorno ao trabalho", "Mudança de função", "Demissional"].map((v) => ({ value: v, label: v }))} />
              <TextField id="fun-asodata" label="Data do ASO" type="date" value={form.aso_data} onChange={(v) => setF({ aso_data: v })} />
              <TextField id="fun-asoval" label="Validade do ASO" type="date" value={form.aso_validade} onChange={(v) => setF({ aso_validade: v })} />
              <TextField id="fun-ferias" label="Conceder férias até" type="date" value={form.ferias_limite} onChange={(v) => setF({ ferias_limite: v })} />
              <Field id="fun-obs" label="Observações" className="sm:col-span-2"><Textarea id="fun-obs" rows={2} value={form.observacoes} onChange={(e) => setF({ observacoes: e.target.value })} /></Field>
            </div>
            <DialogFooter><Button variant="outline" onClick={() => setForm(null)} disabled={busy}>Cancelar</Button><Button onClick={() => void save()} disabled={busy}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Salvar</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {docsOf && (
        <Dialog open onOpenChange={(o) => { if (!o) setDocsOf(null); }}>
          <DialogContent className="max-h-[92vh] max-w-5xl overflow-auto">
            <DialogHeader><DialogTitle>Documentos de {docsOf.nome}</DialogTitle><DialogDescription>Contrato, CNH, ASO, exames, advertências e demais documentos do funcionário.</DialogDescription></DialogHeader>
            <ArchiveDocs table="funcionario_documentos" types={EMPLOYEE_DOC_TYPES} filters={docFilters} onFilters={(p) => setDocFilters((f) => ({ ...f, ...p }))}
              owner={{ column: "funcionario_id", label: "Funcionário", options: [{ value: docsOf.id, label: docsOf.nome }], fixedId: docsOf.id }} />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

/** Every salary change is recorded by the system; shown read-only. */
function SalaryHistory({ id }: { id: string }) {
  const { data = [] } = useQuery({
    queryKey: ["rh", "salarios", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("funcionario_salarios").select("id,salario,salario_tipo,created_at").eq("funcionario_id", id).order("created_at", { ascending: false }).limit(20);
      if (error) throw error;
      return data ?? [];
    },
  });
  if (data.length < 2) return null;
  return (
    <div className="rounded-md border bg-muted/40 p-2 text-xs">
      <div className="mb-1 font-semibold">Histórico de salário</div>
      <ul className="space-y-0.5">{data.map((h) => <li key={h.id} className="flex justify-between gap-3"><span>{fmtDateTime(h.created_at)} · {docTypeLabel(SALARY_TYPES, h.salario_tipo)}</span><span className="font-mono">{h.salario === null ? "Sem valor" : fmtBRL(Number(h.salario))}</span></li>)}</ul>
    </div>
  );
}
