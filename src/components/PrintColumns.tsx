import { useEffect, useState } from "react";
import { Columns3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { resolvePrintColumns, type PrintColumn } from "@/lib/print-columns";

export type PrintColumnsState = { all: PrintColumn[]; selected: string[]; set: (keys: string[] | null) => void };

/** Columns chosen for one printed table, remembered on this device per table (`id`). */
export function usePrintColumns(id: string, all: PrintColumn[], defaults?: string[]): PrintColumnsState {
  const storage = `print-cols:${id}`;
  const [saved, setSaved] = useState<string[] | null>(null);
  useEffect(() => {
    try { const v: unknown = JSON.parse(localStorage.getItem(storage) ?? "null"); setSaved(Array.isArray(v) ? v.map(String) : null); } catch { setSaved(null); }
  }, [storage]);
  return {
    all, selected: resolvePrintColumns(all, saved, defaults),
    set: (keys) => { setSaved(keys); try { if (keys) localStorage.setItem(storage, JSON.stringify(keys)); else localStorage.removeItem(storage); } catch { /* choice stays for this visit */ } },
  };
}

/** Same column picker beside every print button. */
export function PrintColumnsMenu({ cols, className = "h-9", disabled }: { cols: PrintColumnsState; className?: string; disabled?: boolean }) {
  const { all, selected, set } = cols;
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><Button size="sm" variant="outline" className={className} disabled={disabled} title="Escolher as colunas que saem na impressão"><Columns3 className="h-4 w-4 mr-1" />Colunas da impressão ({selected.length}/{all.length})</Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-60 max-h-[70vh] overflow-auto">
      {all.map((c) => <DropdownMenuCheckboxItem key={c.key} checked={selected.includes(c.key)} onSelect={(e) => e.preventDefault()}
        disabled={selected.length === 1 && selected.includes(c.key)}
        onCheckedChange={(on) => set(on ? [...selected, c.key] : selected.filter((k) => k !== c.key))}>{c.label}</DropdownMenuCheckboxItem>)}
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={(e) => { e.preventDefault(); set(all.map((c) => c.key)); }}>Selecionar todas</DropdownMenuItem>
      <DropdownMenuItem onSelect={(e) => { e.preventDefault(); set(null); }}>Restaurar padrão</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}
