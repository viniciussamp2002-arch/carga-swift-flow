import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search } from "lucide-react";

export type ListFilters = { q: string; sit: string; dono: string };
export type Option = { value: string; label: string };

export function Field({ id, label, children, className = "" }: { id: string; label: string; children: ReactNode; className?: string }) {
  return <div className={`space-y-1 ${className}`}><Label htmlFor={id} className="text-[11px]">{label}</Label>{children}</div>;
}

export function TextField({ id, label, value, onChange, type = "text", className = "", placeholder }: { id: string; label: string; value: string; onChange: (v: string) => void; type?: string; className?: string; placeholder?: string }) {
  return <Field id={id} label={label} className={className}><Input id={id} type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} /></Field>;
}

export function PickField({ id, label, value, onChange, options, className = "", placeholder = "Selecione" }: { id: string; label: string; value: string; onChange: (v: string) => void; options: Option[]; className?: string; placeholder?: string }) {
  return (
    <Field id={id} label={label} className={className}>
      <Select value={value || undefined} onValueChange={onChange}>
        <SelectTrigger id={id} aria-label={label}><SelectValue placeholder={placeholder} /></SelectTrigger>
        <SelectContent>{options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
      </Select>
    </Field>
  );
}

/** Search box and up to two selects above a list; "todos" clears a select. */
export function ListToolbar({ filters, onFilters, searchLabel, selects, children }: {
  filters: ListFilters; onFilters: (patch: Partial<ListFilters>) => void; searchLabel: string;
  selects: { key: "sit" | "dono"; label: string; options: Option[] }[]; children?: ReactNode;
}) {
  return (
    <div className="mb-2 flex flex-wrap items-center gap-2">
      <div className="relative min-w-48 flex-1 sm:max-w-xs">
        <Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input aria-label={searchLabel} placeholder={searchLabel} className="h-9 pl-8" value={filters.q} onChange={(e) => onFilters({ q: e.target.value })} />
      </div>
      {selects.map((s) => (
        <Select key={s.key} value={filters[s.key] || "todos"} onValueChange={(v) => onFilters({ [s.key]: v === "todos" ? "" : v })}>
          <SelectTrigger aria-label={s.label} className="h-9 w-auto min-w-40"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="todos">{s.label}: todos</SelectItem>{s.options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
        </Select>
      ))}
      <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export const EXPIRY_FILTER_OPTIONS: Option[] = [
  { value: "alerta", label: "Vencidos ou a vencer" }, { value: "vencido", label: "Vencidos" }, { value: "a_vencer", label: "A vencer (45 dias)" },
  { value: "em_dia", label: "Em dia" }, { value: "sem_validade", label: "Sem validade" }, { value: "substituido", label: "Substituídos" },
];

export function ListState({ loading, error, empty, emptyText }: { loading: boolean; error: boolean; empty: boolean; emptyText: string }) {
  if (error) return <div className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive-ink">Não foi possível carregar. Recarregue a página.</div>;
  if (loading) return <div className="rounded-md border bg-card p-4 text-sm text-muted-foreground">Carregando…</div>;
  if (empty) return <div className="rounded-md border bg-card p-6 text-center text-sm text-muted-foreground">{emptyText}</div>;
  return null;
}

export const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : fallback);
