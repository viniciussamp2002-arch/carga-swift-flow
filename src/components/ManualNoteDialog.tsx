import { useState, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSupplierNames } from "@/hooks/useSupplierNames";
import { buildManualNote, EMPTY_MANUAL_NOTE, isSameManualNote, manualNumberVariants, type ManualNoteForm } from "@/lib/manual-note";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Supplier = { id: string; nome: string; cnpj: string | null };

export function ManualNoteDialog({ cargaEntradaId, fornecedorInicial = "", cnpjInicial = "", onClose, onSaved }: {
  cargaEntradaId: string;
  fornecedorInicial?: string;
  cnpjInicial?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const supplierName = useSupplierNames();
  const [form, setForm] = useState<ManualNoteForm>({ ...EMPTY_MANUAL_NOTE, fornecedor: fornecedorInicial, cnpjEmissor: cnpjInicial });
  const { data: suppliers = [] } = useQuery({
    queryKey: ["fornecedores-lista"],
    queryFn: async () => {
      const result = await supabase.from("fornecedores").select("id,nome,cnpj").order("nome");
      if (result.error) throw result.error;
      return (result.data ?? []) as Supplier[];
    },
  });
  const set = <K extends keyof ManualNoteForm>(key: K, value: ManualNoteForm[K]) => setForm(current => ({ ...current, [key]: value }));

  const save = useMutation({
    mutationFn: async () => {
      const built = buildManualNote(form, cargaEntradaId);
      if ("error" in built) throw new Error(built.error);
      const note = built.data;
      const existing = await supabase.from("notas_fiscais").select("numero,serie,fornecedor,cnpj_emissor").in("numero", manualNumberVariants(note.numero)).limit(100);
      if (existing.error) throw existing.error;
      if ((existing.data ?? []).some(row => isSameManualNote(row, note))) throw new Error("Esta NF já está cadastrada para o mesmo fornecedor e série; ela não foi duplicada.");
      const inserted = await supabase.from("notas_fiscais").insert(note);
      if (inserted.error) throw inserted.error;
    },
    onSuccess: () => {
      toast.success("Nota adicionada à carga. Confirme a chegada para liberá-la no depósito.");
      onSaved();
      onClose();
    },
    onError: error => {
      const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
      toast.error(code === "23505" ? "NF já cadastrada; não foi duplicada." : error instanceof Error ? error.message : "Não foi possível adicionar a nota");
    },
  });

  return <Dialog open onOpenChange={open => { if (!open && !save.isPending) onClose(); }}>
    <DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Adicionar nota manual</DialogTitle>
        <DialogDescription>Preencha os dados da NF. Ela ficará nesta carga aguardando a confirmação de chegada.</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field id="manual-numero" label="Número da NF *"><Input id="manual-numero" inputMode="numeric" autoFocus value={form.numero} onChange={event => set("numero", event.target.value)} /></Field>
        <Field id="manual-serie" label="Série"><Input id="manual-serie" value={form.serie} onChange={event => set("serie", event.target.value)} /></Field>
        <Field id="manual-emissao" label="Data de emissão"><Input id="manual-emissao" type="date" value={form.dataEmissao} onChange={event => set("dataEmissao", event.target.value)} /></Field>
        <Field id="manual-chave" label="Chave de acesso (opcional)"><Input id="manual-chave" inputMode="numeric" maxLength={44} value={form.chave} onChange={event => set("chave", event.target.value)} placeholder="44 números" /></Field>
        <Field id="manual-fornecedor" label="Fornecedor *" className="sm:col-span-2">
          <Input id="manual-fornecedor" list="manual-fornecedores" value={form.fornecedor} onChange={event => {
            const value = event.target.value;
            const match = suppliers.find(supplier => supplier.nome.localeCompare(value, "pt-BR", { sensitivity: "base" }) === 0);
            setForm(current => ({ ...current, fornecedor: value, cnpjEmissor: match?.cnpj?.replace(/\D/g, "") ?? "" }));
          }} placeholder="Selecione ou digite o fornecedor" />
          <datalist id="manual-fornecedores">{suppliers.map(supplier => <option key={supplier.id} value={supplier.nome}>{supplierName(supplier.nome, supplier.cnpj)}</option>)}</datalist>
        </Field>
        <Field id="manual-cnpj-emissor" label="CNPJ do emitente"><Input id="manual-cnpj-emissor" inputMode="numeric" maxLength={18} value={form.cnpjEmissor} onChange={event => set("cnpjEmissor", event.target.value)} /></Field>
        <Field id="manual-cliente" label="Cliente / destinatário *"><Input id="manual-cliente" value={form.cliente} onChange={event => set("cliente", event.target.value)} /></Field>
        <Field id="manual-cnpj-destinatario" label="CNPJ / CPF do destinatário"><Input id="manual-cnpj-destinatario" inputMode="numeric" maxLength={18} value={form.cnpjDestinatario} onChange={event => set("cnpjDestinatario", event.target.value)} /></Field>
        <Field id="manual-cidade" label="Cidade *"><Input id="manual-cidade" value={form.cidade} onChange={event => set("cidade", event.target.value)} /></Field>
        <Field id="manual-uf" label="UF *"><Input id="manual-uf" maxLength={2} value={form.uf} onChange={event => set("uf", event.target.value.toUpperCase())} /></Field>
        <Field id="manual-peso" label="Peso (kg) *"><Input id="manual-peso" inputMode="decimal" value={form.peso} onChange={event => set("peso", event.target.value)} placeholder="0,00" /></Field>
        <Field id="manual-volumes" label="Volumes *"><Input id="manual-volumes" inputMode="numeric" value={form.volumes} onChange={event => set("volumes", event.target.value)} placeholder="0" /></Field>
        <Field id="manual-valor" label="Valor da NF (R$) *"><Input id="manual-valor" inputMode="decimal" value={form.valor} onChange={event => set("valor", event.target.value)} placeholder="0,00" /></Field>
        <Field id="manual-regiao" label="Região"><Input id="manual-regiao" value={form.regiao} onChange={event => set("regiao", event.target.value)} /></Field>
        <Field id="manual-observacoes" label="Observações" className="sm:col-span-2"><Textarea id="manual-observacoes" rows={2} value={form.observacoes} onChange={event => set("observacoes", event.target.value)} /></Field>
      </div>
      <p className="text-xs text-muted-foreground">Sem o XML, a nota não terá a lista de produtos para o picklist. Se houver a chave de acesso, ela poderá ser usada depois para vincular o CT-e.</p>
      <DialogFooter>
        <Button variant="outline" disabled={save.isPending} onClick={onClose}>Cancelar</Button>
        <Button disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Salvando…" : "Adicionar nota"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

function Field({ id, label, className = "", children }: { id: string; label: string; className?: string; children: ReactNode }) {
  return <div className={`space-y-1 ${className}`}><Label htmlFor={id} className="text-[11px]">{label}</Label>{children}</div>;
}
