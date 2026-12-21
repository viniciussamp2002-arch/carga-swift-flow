import { lazy, Suspense, useMemo, useState } from "react";
import { ClientOnly } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { MapPinned } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LiveDot } from "@/components/LiveDot";
import { useClientAliases } from "@/hooks/useClientAliases";
import { findCoords, NOTE_OUTCOME_LABEL, ROUTE_ORIGIN, routeStops, routeSummary, STOP_STATE_LABEL, type GeoIndex, type RouteNote, type RouteReturn, type StopState } from "@/lib/load-route";
import type { RoutePoint } from "./LoadRouteLeaflet";

const RouteMap = lazy(() => import("./LoadRouteLeaflet"));

const STATE_PIN: Record<StopState, string> = { entregue: "route-pin-entregue", parcial: "route-pin-parcial", pendente: "route-pin-pendente", voltou: "route-pin-voltou" };

/** Map icon on the load: opens the cities last-loaded first, green once everything there is delivered. Read-only. */
export function LoadRouteButton({ carga, notas, retornos }: { carga: { numero: number | string; status: string; situacao: string; mapa_layout?: unknown }; notas: RouteNote[]; retornos: RouteReturn[] }) {
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState<{ seq: number; at: number } | null>(null);
  const alias = useClientAliases();
  const geo = useQuery({
    queryKey: ["geo-municipios"], enabled: open, staleTime: Infinity, gcTime: Infinity,
    queryFn: async (): Promise<GeoIndex> => { const r = await fetch("/geo/municipios.json"); if (!r.ok) throw new Error("Não foi possível carregar a localização das cidades"); return r.json(); },
  });
  const onRoad = carga.situacao === "ativa" && carga.status === "em_rota";
  const stops = useMemo(() => routeStops(notas, retornos, carga.mapa_layout, onRoad), [notas, retornos, carga.mapa_layout, onRoad]);
  const summary = routeSummary(stops);
  const located = useMemo(() => stops.map((s) => ({ stop: s, at: findCoords(geo.data, s.cidade, s.uf) })), [stops, geo.data]);
  const points = useMemo<RoutePoint[]>(() => located.flatMap(({ stop, at }) => at ? [{
    seq: stop.seq, label: stop.key, state: stop.state, next: stop.next, lat: at[0], lng: at[1],
    status: `${stop.next ? "Próxima parada · " : ""}${STOP_STATE_LABEL[stop.state]} · ${stop.delivered} de ${stop.total} ${stop.total === 1 ? "nota entregue" : "notas entregues"}`,
    lines: stop.notes.map((n) => `NF ${n.numero} — ${alias(n.cliente, n.cnpj)} — ${NOTE_OUTCOME_LABEL[n.outcome]}`),
  }] : []), [located, alias]);
  const origin = useMemo(() => { const at = findCoords(geo.data, ROUTE_ORIGIN.cidade, ROUTE_ORIGIN.uf); return at ? { label: `${ROUTE_ORIGIN.cidade}/${ROUTE_ORIGIN.uf}`, lat: at[0], lng: at[1] } : null; }, [geo.data]);
  const missing = geo.data ? located.filter((l) => !l.at).length : 0;

  return <>
    <Button variant="outline" size="sm" onClick={() => { setFocus(null); setOpen(true); }}><MapPinned className="h-4 w-4 mr-2" />Ver rota no mapa</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="w-[calc(100%-1rem)] max-w-6xl max-h-[92dvh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>Rota da carga #{carga.numero}</DialogTitle>
          <DialogDescription>
            Ordem de entrega: de baixo para cima no mapa de carregamento — o último carregado é o primeiro entregue. Saída de Teresina/PI. As linhas ligam as cidades em linha reta, não seguem a estrada.
          </DialogDescription>
        </DialogHeader>
        {stops.length === 0 ? <p className="text-sm text-muted-foreground">Esta carga ainda não tem notas.</p> : <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="font-semibold">{summary.done} de {summary.total} {summary.total === 1 ? "cidade concluída" : "cidades concluídas"}</span>
            {summary.next && <span className="inline-flex items-center gap-1.5"><LiveDot label="Próxima parada" />Próxima parada: <strong>{summary.next.key}</strong></span>}
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground sm:ml-auto">
              {(Object.keys(STOP_STATE_LABEL) as StopState[]).map((s) => <span key={s} className="inline-flex items-center gap-1"><span className={`route-pin route-pin-legend ${STATE_PIN[s]}`} aria-hidden="true" />{STOP_STATE_LABEL[s]}</span>)}
            </span>
          </div>
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_21rem]">
            <div className="h-[46dvh] min-h-72 overflow-hidden rounded-md border bg-muted lg:h-[62dvh]">
              {geo.isError ? <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center text-sm"><p>Não foi possível carregar o mapa agora.</p><Button size="sm" variant="outline" onClick={() => geo.refetch()}>Tentar de novo</Button></div>
                : !geo.data ? <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Carregando mapa…</div>
                : <ClientOnly fallback={null}><Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-muted-foreground">Carregando mapa…</div>}><RouteMap origin={origin} points={points} focus={focus} /></Suspense></ClientOnly>}
            </div>
            <ol className="space-y-1.5 lg:max-h-[62dvh] lg:overflow-y-auto" aria-label="Paradas na sequência">
              {located.map(({ stop, at }) => <li key={stop.key}>
                <button type="button" disabled={!at} onClick={() => setFocus({ seq: stop.seq, at: Date.now() })} title={at ? "Mostrar no mapa" : undefined}
                  className={`w-full rounded-md border bg-card p-2 text-left text-sm ${at ? "cursor-pointer hover:bg-muted" : ""} ${focus?.seq === stop.seq ? "ring-2 ring-ring" : ""}`}>
                  <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
                    <span className={`route-pin ${STATE_PIN[stop.state]}`}>{stop.seq}</span>
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{stop.key}</div>
                      <div className="text-xs text-muted-foreground">{STOP_STATE_LABEL[stop.state]} · {stop.delivered} de {stop.total} {stop.total === 1 ? "nota entregue" : "notas entregues"}{stop.returned ? ` · ${stop.returned} ${stop.returned === 1 ? "voltou" : "voltaram"}` : ""}</div>
                    </div>
                  </div>
                  {stop.next && <div className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold"><LiveDot label="Próxima parada" />Próxima parada</div>}
                  {!at && geo.data && <div className="mt-1 text-xs text-warning-tint-foreground">Cidade sem localização no mapa — confira o nome na nota.</div>}
                  <ul className="mt-1.5 space-y-0.5 text-xs">
                    {stop.notes.map((n) => <li key={n.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                      <span className="truncate"><span className="font-mono">NF {n.numero}</span> · {alias(n.cliente, n.cnpj)}</span>
                      <span className={n.outcome === "entregue" ? "font-semibold text-success-ink" : n.outcome === "pendente" ? "text-muted-foreground" : "font-semibold text-destructive-ink"}>{NOTE_OUTCOME_LABEL[n.outcome]}</span>
                    </li>)}
                  </ul>
                </button>
              </li>)}
            </ol>
          </div>
          {missing > 0 && <p className="text-xs text-warning-tint-foreground">{missing} {missing === 1 ? "cidade não foi encontrada" : "cidades não foram encontradas"} no mapa e {missing === 1 ? "aparece" : "aparecem"} só na lista.</p>}
        </>}
      </DialogContent>
    </Dialog>
  </>;
}
