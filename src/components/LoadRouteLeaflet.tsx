import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { StopState } from "@/lib/load-route";

export type RoutePoint = { seq: number; label: string; state: StopState; next: boolean; lat: number; lng: number; status: string; lines: string[] };

/** Browser-only map (Leaflet + OpenStreetMap tiles, no key). Loaded lazily; it only draws what the route logic already decided. */
export default function LoadRouteLeaflet({ origin, points, focus }: { origin: { label: string; lat: number; lng: number } | null; points: RoutePoint[]; focus: { seq: number; at: number } | null }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const markers = useRef(new Map<number, L.Marker>());
  const fitted = useRef("");
  const fit = useRef<() => void>(() => {});
  const moved = useRef(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const m = L.map(el, { zoomControl: true, attributionControl: true });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "&copy; OpenStreetMap contributors" }).addTo(m);
    m.setView([-6.6, -42.7], 6);
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    // The dialog animates open, so the box gets its final size after the map was created.
    // Until the person moves the map, every size change frames the whole route again.
    const ro = new ResizeObserver(() => { m.invalidateSize(); if (!moved.current) fit.current(); });
    ro.observe(el);
    const touch = () => { moved.current = true; };
    for (const ev of ["pointerdown", "wheel", "keydown"] as const) el.addEventListener(ev, touch, { passive: true });
    return () => { ro.disconnect(); for (const ev of ["pointerdown", "wheel", "keydown"] as const) el.removeEventListener(ev, touch); m.remove(); map.current = null; layer.current = null; };
  }, []);

  useEffect(() => {
    const m = map.current; const g = layer.current;
    if (!m || !g) return;
    g.clearLayers(); markers.current.clear();
    let prev: [number, number] | null = origin ? [origin.lat, origin.lng] : null;
    for (const p of points) {
      const here: [number, number] = [p.lat, p.lng];
      if (prev) L.polyline([prev, here], { className: `route-line ${p.state === "entregue" ? "route-line-done" : "route-line-todo"}`, weight: 4, interactive: false }).addTo(g);
      prev = here;
    }
    const sameAsOrigin = (p: RoutePoint) => origin !== null && p.lat === origin.lat && p.lng === origin.lng;
    if (origin && !points.some(sameAsOrigin)) {
      L.marker([origin.lat, origin.lng], { icon: L.divIcon({ className: "", html: '<span class="route-pin route-pin-origin">T</span>', iconSize: [28, 28], iconAnchor: [14, 14] }), title: `Saída: ${origin.label}`, keyboard: false })
        .bindTooltip(`Saída · ${origin.label}`, { direction: "right", offset: [14, 0] }).addTo(g);
    }
    // City names stay on the map only where there is room; on a phone they would cover each other, and the list below names every stop.
    const roomy = m.getSize().x >= 600;
    for (const p of points) {
      const popup = document.createElement("div");
      popup.className = "route-popup";
      const title = document.createElement("strong"); title.textContent = `${p.seq}. ${p.label}`; popup.append(title);
      const status = document.createElement("div"); status.className = "route-popup-status"; status.textContent = p.status; popup.append(status);
      for (const line of p.lines) { const row = document.createElement("div"); row.textContent = line; popup.append(row); }
      const marker = L.marker([p.lat, p.lng], {
        icon: L.divIcon({ className: "", html: `<span class="route-pin route-pin-${p.state}${p.next ? " route-pin-next" : ""}">${p.seq}</span>`, iconSize: [28, 28], iconAnchor: [14, 14] }),
        title: `${p.seq}. ${p.label} — ${p.status}`, alt: `${p.seq}. ${p.label} — ${p.status}`, zIndexOffset: p.next ? 500 : 0,
      }).bindPopup(popup, { maxWidth: 280 }).bindTooltip(p.label, { permanent: roomy, direction: "right", offset: [14, 0], className: "route-tip" }).addTo(g);
      markers.current.set(p.seq, marker);
    }
    // Refit only when the set of places changes, so a delivery confirmed meanwhile does not move the map under the person.
    const shape = [origin ? `${origin.lat},${origin.lng}` : "", ...points.map((p) => `${p.lat},${p.lng}`)].join("|");
    const all: [number, number][] = [...(origin ? [[origin.lat, origin.lng] as [number, number]] : []), ...points.map((p) => [p.lat, p.lng] as [number, number])];
    fit.current = () => {
      if (all.length === 1 && all[0]) m.setView(all[0], 11, { animate: false });
      else if (all.length > 1) m.fitBounds(L.latLngBounds(all), { padding: [40, 40], maxZoom: 11, animate: false });
    };
    if (shape !== fitted.current) { fitted.current = shape; moved.current = false; fit.current(); }
  }, [origin, points]);

  useEffect(() => {
    if (focus === null) return;
    const marker = markers.current.get(focus.seq); const m = map.current;
    if (!marker || !m) return;
    moved.current = true;
    m.setView(marker.getLatLng(), Math.max(m.getZoom(), 9), { animate: false });
    marker.openPopup();
  }, [focus]);

  return <div ref={box} className="isolate h-full w-full rounded-md" role="application" aria-label="Mapa da rota da carga" />;
}
