import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { Camera, Loader2, X } from "lucide-react";
import { lerCanhotosAgrupados } from "@/lib/office-documents.functions";
import { assignGroupedProofs } from "@/lib/grouped-delivery";
import { canOfficeDeliverNote } from "@/lib/load-lifecycle";
import type { ProofReading } from "@/lib/proof-match";

const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza" }).format(new Date());
const FIELDS = "id,numero,serie,chave_nfe,chaves_agrupadas,numeros_agrupados,cliente,cnpj_destinatario,cidade,status,recebida,carga_id,cargas:carga_id(numero,status,situacao)";
type Foto = { id: string; file: File; url: string; path: string | null; lendo: boolean; lidos: ProofReading[]; erro: string | null };
const extOf = (f: File) => (f.name.includes(".") ? f.name.split(".").pop() ?? "jpg" : "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";

/** Grouped office delivery for a romaneio: photos with several receipts pre-select the notes; the operator confirms. Uses the same delivery RPC as the single-note dialog. */
export function BaixaAgrupadaDialog({ romaneio, notaIds, userId, alias, onClose }: { romaneio: { numero: string }; notaIds: string[]; userId: string; alias: (c: string, cnpj: string | null) => string; onClose: () => void }) {
  const qc = useQueryClient();
  const read = useServerFn(lerCanhotosAgrupados);
  const [data, setData] = useState(hoje());
  const [obs, setObs] = useState("");
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [marca, setMarca] = useState<Record<string, boolean>>({});
  const [fotoDe, setFotoDe] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [zoom, setZoom] = useState<string | null>(null);
  const usados = useRef(new Set<string>());
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const { data: notas = [], isPending } = useQuery({
    queryKey: ["baixa-agrupada-notas", notaIds],
    queryFn: async () => {
      const out: any[] = [];
      for (let i = 0; i < notaIds.length; i += 150) {
        const q = await supabase.from("notas_fiscais").select(FIELDS).in("id", notaIds.slice(i, i + 150)).order("numero");
        if (q.error) throw q.error;
        out.push(...(q.data ?? []));
      }
      return out;
    },
  });
  const bloqueio = (n: any) => (n.status === "entregue" ? "Já entregue" : !n.recebida ? "Aguardando disponibilidade física" : !canOfficeDeliverNote(n) ? "A carga desta nota não está ativa" : null);
  const { byNote, unmatched } = useMemo(() => assignGroupedProofs(fotos.map((f) => f.lidos), notas), [fotos, notas]);
  const marcada = (n: any) => !bloqueio(n) && (marca[n.id] ?? byNote[n.id] !== undefined);
  const fotoDaNota = (n: any): Foto | undefined => fotos.find((f) => f.id === fotoDe[n.id]) ?? (byNote[n.id] !== undefined ? fotos[byNote[n.id] ?? 0] : fotos[0]);
  const livres = notas.filter((n) => !bloqueio(n));
  const selecionadas = notas.filter(marcada);
  const lendo = fotos.some((f) => f.lendo);
  const patch = (id: string, p: Partial<Foto>) => setFotos((l) => l.map((f) => (f.id === id ? { ...f, ...p } : f)));

  async function adicionar(files: File[]) {
    for (const file of files) {
      if (!file.type.startsWith("image/")) { toast.error(`${file.name}: envie fotos (imagem)`); continue; }
      if (file.size > 15 * 1024 * 1024) { toast.error(`${file.name}: foto acima de 15 MB`); continue; }
      const id = crypto.randomUUID(); const url = URL.createObjectURL(file); urls.current.push(url);
      setFotos((l) => [...l, { id, file, url, path: null, lendo: true, lidos: [], erro: null }]);
      const path = `escritorio/${userId}/lote-${id}.${extOf(file)}`;
      const up = await supabase.storage.from("comprovantes").upload(path, file, { contentType: file.type, upsert: false });
      if (up.error) { toast.error(`${file.name}: falha ao enviar a foto`); setFotos((l) => l.filter((f) => f.id !== id)); continue; }
      try {
        const r = await read({ data: { path } });
        patch(id, { path, lendo: false, lidos: r.canhotos, erro: r.erro });
      } catch { patch(id, { path, lendo: false, erro: "Leitura automática indisponível — marque as notas manualmente" }); }
    }
  }

  async function confirmar() {
    if (!data || !selecionadas.length || lendo) return;
    const falhas: string[] = []; let ok = 0;
    for (const n of selecionadas) {
      setBusy(`Registrando NF ${n.numero} (${ok + falhas.length + 1} de ${selecionadas.length})…`);
      try {
        const f = fotoDaNota(n);
        let path: string | undefined;
        if (f?.path) {
          // The proof table keeps one row per file, so every note after the first gets its own full copy of the same photo.
          if (!usados.current.has(f.path)) path = f.path;
          else {
            path = `escritorio/${userId}/${n.id}-${crypto.randomUUID()}.${extOf(f.file)}`;
            const up = await supabase.storage.from("comprovantes").upload(path, f.file, { contentType: f.file.type, upsert: false });
            if (up.error) throw new Error("falha ao enviar a foto");
          }
        }
        const { error } = await supabase.rpc("baixa_direta_entrega", { _nota: n.id, _data: data, _obs: [`Baixa agrupada do romaneio ${romaneio.numero}`, obs.trim()].filter(Boolean).join(" — "), ...(path ? { _path: path } : {}) });
        if (error) throw new Error(error.message);
        if (path) usados.current.add(path);
        ok++;
      } catch (e: any) { falhas.push(`NF ${n.numero}: ${e?.message ?? "erro"}`); }
    }
    setBusy("");
    await qc.invalidateQueries();
    setMarca({});
    if (ok) toast.success(`${ok} nota(s) do romaneio ${romaneio.numero} entregue(s)`);
    if (falhas.length) toast.error(`Não foi possível dar baixa em ${falhas.length} nota(s): ${falhas.join(" • ")}`, { duration: 15000 });
    else onClose();
  }

  return <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
    <DialogContent className="max-w-3xl max-h-[92vh] overflow-auto">
      <DialogHeader><DialogTitle>Dar baixa agrupada — Romaneio {romaneio.numero}</DialogTitle>
        <DialogDescription>Anexe uma ou várias fotos dos canhotos. O sistema lê os números e marca as notas reconhecidas; confira antes de confirmar. A foto fica guardada inteira em cada nota.</DialogDescription></DialogHeader>
      <div className="grid gap-3 text-sm">
        <div className="grid sm:grid-cols-2 gap-3">
          <div><Label htmlFor="ba-data">Data efetiva da entrega *</Label><Input id="ba-data" type="date" max={hoje()} value={data} onChange={(e) => setData(e.target.value)} /></div>
          <div><Label htmlFor="ba-fotos">Fotos dos canhotos</Label><Input id="ba-fotos" type="file" accept="image/*" multiple disabled={!!busy} onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; void adicionar(fs); }} /></div>
        </div>
        {fotos.length > 0 && <div className="flex flex-wrap gap-2">{fotos.map((f, i) => <div key={f.id} className="relative w-28 rounded-md border bg-card p-1 text-xs">
          <button type="button" className="block w-full" aria-label={`Ampliar foto ${i + 1}`} onClick={() => setZoom(f.url)}><img src={f.url} alt={`Foto ${i + 1}`} className="h-20 w-full rounded object-cover" /></button>
          <div className="mt-1 font-semibold">Foto {i + 1}</div>
          <div className="text-muted-foreground">{f.lendo ? <span className="inline-flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" />Lendo…</span> : f.erro ? "Leitura indisponível" : `${f.lidos.length} canhoto(s) lido(s)`}</div>
          {!busy && !f.lendo && !usados.current.has(f.path ?? "") && <button type="button" aria-label={`Remover foto ${i + 1}`} className="absolute right-1 top-1 rounded bg-background/90 p-0.5 border" onClick={() => setFotos((l) => l.filter((x) => x.id !== f.id))}><X className="h-3 w-3" /></button>}
        </div>)}</div>}
        {fotos.some((f) => f.erro) && <p className="rounded-md border border-warning/50 bg-warning/15 p-2 text-xs">A leitura automática não funcionou em alguma foto. Marque as notas manualmente; a foto será anexada do mesmo jeito.</p>}
        {unmatched.length > 0 && <p className="rounded-md border border-warning/50 bg-warning/15 p-2 text-xs">Números lidos que não foram marcados (não são deste romaneio ou batem com mais de uma nota): {unmatched.map((u) => `${u.label} (foto ${u.photo + 1})`).join(", ")}. Confira e marque manualmente se for o caso.</p>}
        <div className="flex flex-wrap items-center gap-2">
          <b>{selecionadas.length} de {livres.length} nota(s) pendente(s) marcadas</b>
          <Button size="sm" variant="outline" className="h-7 text-xs ml-auto" disabled={!!busy || !livres.length} onClick={() => setMarca(Object.fromEntries(livres.map((n) => [n.id, true])))}>Marcar todas</Button>
          <Button size="sm" variant="outline" className="h-7 text-xs" disabled={!!busy || !livres.length} onClick={() => setMarca(Object.fromEntries(livres.map((n) => [n.id, false])))}>Desmarcar todas</Button>
        </div>
        <div className="border rounded-md overflow-auto"><table className="table-erp">
          <thead><tr><th className="w-8" /><th>Nota fiscal</th><th>Cliente</th><th>Cidade</th><th>Leitura</th><th>Foto anexada</th></tr></thead>
          <tbody>{notas.map((n) => { const b = bloqueio(n); const lida = byNote[n.id] !== undefined; const f = fotoDaNota(n); return <tr key={n.id} className={b ? "text-muted-foreground" : ""}>
            <td><Checkbox aria-label={`Dar baixa na NF ${n.numero}`} disabled={!!b || !!busy} checked={marcada(n)} onCheckedChange={(v) => setMarca((m) => ({ ...m, [n.id]: v === true }))} /></td>
            <td className="font-mono">{n.numero}</td><td title={n.cliente}>{alias(n.cliente, n.cnpj_destinatario ?? null)}</td><td>{n.cidade}</td>
            <td>{b ?? (lida ? <span className="text-success-ink font-medium">Canhoto reconhecido</span> : fotos.length ? "Não reconhecida" : "—")}</td>
            <td>{b || !marcada(n) ? "—" : !fotos.length ? "Sem canhoto" : fotos.length === 1 ? "Foto 1" :
              <select aria-label={`Foto da NF ${n.numero}`} className="h-7 rounded border bg-background px-1 text-xs" disabled={!!busy} value={f?.id ?? ""} onChange={(e) => setFotoDe((m) => ({ ...m, [n.id]: e.target.value }))}>{fotos.map((x, i) => <option key={x.id} value={x.id}>Foto {i + 1}</option>)}</select>}</td>
          </tr>; })}{!notas.length && <tr><td colSpan={6} className="text-muted-foreground">{isPending ? "Carregando…" : "Romaneio sem notas."}</td></tr>}</tbody>
        </table></div>
        <div><Label htmlFor="ba-obs">Observação</Label><Textarea id="ba-obs" rows={2} value={obs} onChange={(e) => setObs(e.target.value)} /></div>
      </div>
      <DialogFooter>
        {busy && <span className="mr-auto self-center text-xs text-muted-foreground">{busy}</span>}
        <Button variant="outline" disabled={!!busy} onClick={onClose}>Cancelar</Button>
        <Button disabled={!!busy || lendo || !data || !selecionadas.length} onClick={confirmar}><Camera className="h-4 w-4 mr-1" />{lendo ? "Lendo canhotos…" : `Dar baixa em ${selecionadas.length} nota(s)`}</Button>
      </DialogFooter>
      {zoom && <Dialog open onOpenChange={(o) => !o && setZoom(null)}><DialogContent className="max-w-4xl"><DialogHeader><DialogTitle>Foto dos canhotos</DialogTitle></DialogHeader><img src={zoom} alt="Foto dos canhotos ampliada" className="w-full max-h-[78vh] object-contain" /></DialogContent></Dialog>}
    </DialogContent>
  </Dialog>;
}
