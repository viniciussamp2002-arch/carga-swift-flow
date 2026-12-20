/** Small pulsing light for something happening right now (e.g. a load on the road). The pulse stops for people who prefer reduced motion; the dot stays. */
export function LiveDot({ label = "Em andamento", className = "" }: { label?: string; className?: string }) {
  return (
    <span className={`relative inline-flex h-2.5 w-2.5 shrink-0 ${className}`} role="img" aria-label={label} title={label}>
      <span className="absolute inline-flex h-full w-full rounded-full bg-success opacity-75 animate-ping motion-reduce:hidden" aria-hidden="true" />
      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-success" aria-hidden="true" />
    </span>
  );
}
