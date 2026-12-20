/** Small pastel-yellow water-drop light for something happening right now (e.g. a load on the road). The pulse stops for people who prefer reduced motion; the dot stays. */
export function LiveDot({ label = "Em andamento", className = "" }: { label?: string; className?: string }) {
  return (
    <span className={`relative inline-flex h-2.5 w-2.5 shrink-0 ${className}`} role="img" aria-label={label} title={label}>
      <span className="live-dot-ripple absolute inline-flex h-full w-full rounded-full border border-live-dot-edge bg-live-dot/40" aria-hidden="true" />
      <span className="live-dot-core relative inline-flex h-2.5 w-2.5 rounded-full border border-live-dot-edge bg-live-dot" aria-hidden="true" />
    </span>
  );
}
