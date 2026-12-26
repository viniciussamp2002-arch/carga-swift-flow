import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Printer, Search, Sparkles, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/StatusBadge";
import { NotaLink } from "@/components/Consulta";
import { useClientAliases } from "@/hooks/useClientAliases";
import { fmtNum } from "@/lib/format";
import { parseDecimal } from "@/lib/archive";
import { PrintColumnsDialog, usePrintColumns } from "@/components/PrintColumns";
import { CHECK_PRINT_COLUMNS, checklistMeta, separationChecklist } from "@/lib/separation-check-print";
import { openReport } from "@/lib/print-report";
import { analisarSobraFalta } from "@/lib/separation-check.functions";
import { clueLevel, separationClues, separationProducts, similarProducts, type AiCheck, type CheckNote, type ClueLevel, type Discrepancy } from "@/lib/separation-check";

const LEVEL: Record<ClueLevel, { label: string; cls: string }> = {
  alta: { label: "Conferir primeiro", cls: "text-destructive-ink border-destructive/40" },
  media: { label: "Provável", cls: "text-warning-ink border-warning/50" },
  baixa: { label: "Possível", cls: "text-muted-foreground" },
};
const q = (n: number) => fmtNum(n, Number.isInteger(n) ? 0 : 3);

/** Leftover/shortage search of an inbound load: points to the notes where the separation mistake probably is. Read-only. */
export function SeparationCheck({ cargaId, loadLabel, notas, open, onOpenChange }: { cargaId: string; loadLabel: string; notas: CheckNote[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const alias = useClientAliases();
  const analisar = useServerFn(analisarSobraFalta);
  const { produtos, semItens } = useMemo(() => separationProducts(notas), [notas]);
  const [busca, setBusca] = useState("");
  const [key, setKey] = useState<string | null>(null);
  const [tipo, setTipo] = useState<Discrepancy["tipo"]>("sobra");
  const [qtd, setQtd] = useState("");
  const [itens, setItens] = useState<Discrepancy[]>([]);
  const [ai, setAi] = useState<AiCheck | null>(null);
  const print = usePrintColumns("conferencia-produtos-entrada", CHECK_PRINT_COLUMNS);

  const byKey = useMemo(() => new Map(produtos.map((p) => [p.key, p])), [produtos]);
  const matches = useMemo(() => {
    const terms = busca.trim().toUpperCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    return produtos.filter((p) => { const hay = `${p.codigo} ${p.descricao}`.toUpperCase(); return terms.every((t) => hay.includes(t)); }).slice(0, 30);
  }, [busca, produtos]);
  const chosen = key ? byKey.get(key) : undefined;
  const requestedProducts = useMemo(() => [...new Set(itens.map((d) => d.key))].flatMap((k) => { const p = byKey.get(k); return p ? [p] : []; }), [itens, byKey]);
  const printProducts = (products: typeof produtos) => print.ask(() => {
    const body = separationChecklist(products, notas, print.selected, alias, itens);
    if (!openReport("Checklist de conferência por produto", checklistMeta(loadLabel, semItens), body)) toast.error("Permita abrir a janela de impressão no navegador e tente novamente.");
  });
  const clues = useMemo(() => separationClues(produtos, itens), [produtos, itens]);
  const amount = parseDecimal(qtd);
  const change = (next: Discrepancy[]) => { setItens(next); setAi(null); };
  const add = () => {
    if (!chosen || !(amount && amount > 0)) return;
    change([...itens.filter((d) => !(d.key === chosen.key && d.tipo === tipo)), { key: chosen.key, tipo, quantidade: amount }]);
    setKey(null); setBusca(""); setQtd("");
  };
  const ask = useMutation({
    mutationFn: () => analisar({ data: { cargaId, itens } }),
    onSuccess: (r) => { if (r.erro) { toast.error(r.erro); return; } setAi(JSON.parse(r.json) as AiCheck); },
    onError: () => toast.error("A IA não conseguiu responder agora. As pistas calculadas continuam valendo; tente de novo."),
  });

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
      <DialogHeader><DialogTitle>Sobra e falta na separação</DialogTitle></DialogHeader>
      <p className="text-sm text-muted-foreground">Pesquise um produto para ver quem pede e imprimir uma relação para conferir no depósito. Se informar quanto sobrou ou faltou, o sistema também aponta onde o erro provavelmente está. Nada é alterado.</p>
      {!produtos.length && <p className="rounded border border-warning/50 p-3 text-sm text-warning-ink">Nenhuma nota desta carga tem os produtos guardados. Importe o XML das notas para usar esta pesquisa.</p>}
      {!!produtos.length && !!semItens.length && <p className="text-xs text-warning-ink">{semItens.length} nota(s) sem produtos guardados ficam fora da pesquisa: {semItens.join(", ")}</p>}

      {!!produtos.length && <div className="space-y-3 rounded border p-3">
        {!chosen ? <div className="space-y-2">
          <Label htmlFor="sep-busca">Pesquisar produto para conferência</Label>
          <div className="relative"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" /><Input id="sep-busca" className="pl-8" placeholder="Digite o código ou parte do nome" value={busca} onChange={(e) => setBusca(e.target.value)} autoComplete="off" /></div>
          {!!busca.trim() && <ul className="max-h-56 divide-y overflow-y-auto rounded border" aria-label="Produtos encontrados">
            {matches.map((p) => <li key={p.key}><button type="button" className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-2 px-2 py-1.5 text-left text-sm hover:bg-accent" onClick={() => setKey(p.key)}>
              <span className="min-w-0"><span className="font-mono text-xs text-muted-foreground">{p.codigo}</span> <span className="break-words">{p.descricao}</span></span>
              <span className="shrink-0 text-xs text-muted-foreground">{q(p.total)} {p.unidade} · {p.pedidos.length} nota(s)</span>
            </button></li>)}
            {!matches.length && <li className="px-2 py-2 text-sm text-muted-foreground">Nenhum produto desta carga com esse código ou nome.</li>}
          </ul>}
        </div> : <div className="space-y-3">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
            <div className="min-w-0 text-sm"><span className="font-mono text-xs text-muted-foreground">{chosen.codigo}</span> <strong className="break-words">{chosen.descricao}</strong><div className="text-xs text-muted-foreground">Pedido nesta carga: {q(chosen.total)} {chosen.unidade} em {chosen.pedidos.length} nota(s)</div></div>
            <Button type="button" size="sm" variant="ghost" className="h-8 shrink-0" onClick={() => setKey(null)}>Trocar produto</Button>
          </div>
          <section className="space-y-2" aria-label="Clientes que pedem o produto">
            <div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">Quem pede este produto · {chosen.pedidos.length} nota(s)</h3><Button type="button" size="sm" variant="outline" className="h-8" onClick={() => printProducts([chosen])}><Printer className="mr-1 h-4 w-4" />Imprimir relação deste produto</Button></div>
            <p className="text-xs text-muted-foreground">Todos os pedidos deste produto na carga, não apenas as notas suspeitas. Não precisa informar sobra ou falta para imprimir.</p>
            <ul className="max-h-64 space-y-1 overflow-y-auto">{chosen.pedidos.map((a) => { const n = notas.find((note) => note.id === a.notaId); return <li key={a.notaId} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded border p-2 text-sm"><div className="min-w-0"><strong className="break-words">{alias(a.cliente, a.cnpj)}</strong><div className="text-xs text-muted-foreground">NF <NotaLink id={a.notaId} numero={a.numero} /> · {[n?.cidade, n?.uf].filter(Boolean).join(" / ") || "Cidade não informada"}</div></div><span className="shrink-0">{q(a.quantidade)} {chosen.unidade}</span></li>; })}</ul>
          </section>
          <div className="flex flex-wrap items-end gap-2">
            <div role="group" aria-label="Sobrou ou faltou" className="flex gap-1">
              <Button type="button" size="sm" variant={tipo === "sobra" ? "default" : "outline"} aria-pressed={tipo === "sobra"} onClick={() => setTipo("sobra")}>Sobrou</Button>
              <Button type="button" size="sm" variant={tipo === "falta" ? "default" : "outline"} aria-pressed={tipo === "falta"} onClick={() => setTipo("falta")}>Faltou</Button>
            </div>
            <div><Label htmlFor="sep-qtd" className="text-xs">Quantidade ({chosen.unidade})</Label><Input id="sep-qtd" className="h-9 w-28" inputMode="decimal" value={qtd} onChange={(e) => setQtd(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} autoFocus /></div>
            <Button type="button" size="sm" disabled={!(amount && amount > 0)} onClick={add}>Pesquisar</Button>
          </div>
        </div>}
        {!!itens.length && <ul className="flex flex-wrap gap-1.5" aria-label="Sobras e faltas informadas">{itens.map((d) => { const p = byKey.get(d.key); return <li key={`${d.key}|${d.tipo}`} className="inline-flex items-center gap-1 rounded border bg-muted px-2 py-1 text-xs">
          <strong>{d.tipo === "sobra" ? "Sobrou" : "Faltou"} {q(d.quantidade)} {p?.unidade}</strong> <span className="break-words">{p?.descricao}</span>
          <button type="button" aria-label={`Remover ${p?.descricao ?? "produto"}`} className="rounded p-0.5 hover:bg-accent" onClick={() => change(itens.filter((x) => x !== d))}><X className="h-3.5 w-3.5" /></button>
        </li>; })}</ul>}
        {!!itens.length && <p className="text-xs text-muted-foreground">Se sobrou um produto e faltou outro, informe os dois: o sistema procura a nota onde um pode ter ido no lugar do outro.</p>}
        {!!requestedProducts.length && <Button type="button" size="sm" variant="outline" onClick={() => printProducts(requestedProducts)}><Printer className="mr-1 h-4 w-4" />Imprimir relação dos produtos pesquisados</Button>}
      </div>}

      {!!itens.length && <section className="space-y-2" aria-label="Onde conferir">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">Onde conferir</h3>
          <Button type="button" size="sm" variant="outline" className="ml-auto h-8" disabled={ask.isPending} onClick={() => ask.mutate()}><Sparkles className="mr-1 h-4 w-4" />{ask.isPending ? "Analisando…" : "Pedir opinião da IA"}</Button>
        </div>
        {ai && <div className="space-y-2 rounded border border-primary/40 p-3 text-sm" aria-label="Opinião da IA">
          <div className="flex items-center gap-1 text-xs font-semibold text-primary"><Sparkles className="h-3.5 w-3.5" />Opinião da IA — confira no depósito antes de corrigir</div>
          {ai.resumo && <p>{ai.resumo}</p>}
          {!!ai.suspeitas.length && <ol className="space-y-1.5">{ai.suspeitas.map((s, i) => <li key={`${s.notaId}|${s.codigo}`} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
            <span className="text-muted-foreground">{i + 1}.</span>
            <span className="min-w-0"><span className="font-semibold">NF <NotaLink id={s.notaId} numero={s.numero} /></span> <StatusBadge className={LEVEL[s.chance].cls}>{LEVEL[s.chance].label}</StatusBadge> <span className="break-words">{s.motivo}</span></span>
          </li>)}</ol>}
          {!ai.suspeitas.length && <p className="text-muted-foreground">A IA não apontou nenhuma nota desta carga com segurança.</p>}
          {!!ai.conferir.length && <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">{ai.conferir.map((c) => <li key={c}>{c}</li>)}</ul>}
        </div>}
        {!clues.length && <p className="text-sm text-muted-foreground">Nenhuma nota desta carga pede esse produto.</p>}
        <ul className="space-y-1.5">{clues.map((c) => { const lv = LEVEL[clueLevel(c.pontos)]; return <li key={`${c.notaId}|${c.key}|${c.tipo}`} className="rounded border p-2 text-sm">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold">NF <NotaLink id={c.notaId} numero={c.numero} /></span>
            <StatusBadge className={lv.cls}>{lv.label}</StatusBadge>
            <span className="min-w-0 break-words text-muted-foreground">{alias(c.cliente, c.cnpj)}</span>
            <span className="ml-auto shrink-0 text-xs">pede <strong>{q(c.pede)} {c.unidade}</strong></span>
          </div>
          <div className="mt-0.5 break-words">{c.motivo}</div>
          {itens.length > 1 && <div className="break-words text-xs text-muted-foreground">{c.codigo} · {c.descricao}</div>}
        </li>; })}</ul>
        {itens.map((d) => { const p = byKey.get(d.key); const sim = p ? similarProducts(produtos, p.key) : []; return p && sim.length ? <div key={`sim|${d.key}|${d.tipo}`} className="rounded border p-2 text-xs">
          <div className="font-semibold">Produtos parecidos com {p.descricao} nesta carga</div>
          <p className="text-muted-foreground">Vale contar estes também: se um deles {d.tipo === "sobra" ? "faltou" : "sobrou"}, pode ter havido troca.</p>
          <ul className="mt-1 space-y-0.5">{sim.map((s) => <li key={s.key} className="break-words"><span className="font-mono">{s.codigo}</span> {s.descricao} — {q(s.total)} {s.unidade} em {s.pedidos.length} nota(s)</li>)}</ul>
        </div> : null; })}
      </section>}
      <PrintColumnsDialog cols={print} />
    </DialogContent>
  </Dialog>;
}
