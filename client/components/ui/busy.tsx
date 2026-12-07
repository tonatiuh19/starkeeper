export function BusyDots({ label }: { label: string }) {
  return (
    <>
      <span
        data-testid="button-loading"
        aria-hidden
        className="pointer-events-none absolute bottom-0 left-0 h-0.5 w-1/3 bg-star motion-safe:animate-code-sweep"
      />
      <span className="relative inline-flex items-center gap-2">
        <span className="inline-flex gap-1" aria-hidden>
          {[0, 1, 2].map((step) => (
            <span
              key={step}
              className="h-1.5 w-1.5 bg-star motion-safe:animate-code-pip"
              style={{ animationDelay: `${step * 160}ms` }}
            />
          ))}
        </span>
        {label}
      </span>
    </>
  );
}

export function PanelCover({ show, label }: { show: boolean; label: string }) {
  if (!show) return null;
  return (
    <div className="absolute inset-0 z-20 grid place-items-center bg-background/90" role="status" aria-live="polite">
      <span className="relative inline-flex h-12 items-center overflow-hidden border border-border bg-card px-4 font-semibold shadow-[4px_4px_0_0_hsl(var(--star))]">
        <BusyDots label={label} />
      </span>
    </div>
  );
}
