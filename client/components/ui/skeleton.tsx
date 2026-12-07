import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("animate-pulse bg-muted", className)} {...props} />;
}

function BaySkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-3" aria-hidden>
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border border-border bg-card p-4">
          <span className="grid min-w-0 gap-2">
            <Skeleton className="h-5 w-28 max-w-full" />
            <Skeleton className="h-3 w-40 max-w-full" />
          </span>
          <Skeleton className="h-4 w-16" />
        </div>
      ))}
    </div>
  );
}

function StatSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3" aria-hidden>
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="min-w-0 border border-border bg-card p-4">
          <Skeleton className="h-3 w-24 max-w-full" />
          <Skeleton className="mt-3 h-8 w-12" />
        </div>
      ))}
    </div>
  );
}

function LinesSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="mt-3 grid gap-2" aria-hidden>
      {Array.from({ length: count }).map((_, index) => (
        <Skeleton key={index} className="h-4 max-w-full" style={{ width: `${88 - index * 14}%` }} />
      ))}
    </div>
  );
}

function FactSkeleton() {
  return (
    <dl className="grid gap-4 border border-border bg-card p-5 sm:grid-cols-2" aria-hidden>
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="min-w-0">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="mt-2 h-5 w-32 max-w-full" />
        </div>
      ))}
    </dl>
  );
}

function ConsoleSkeleton({ label }: { label: string }) {
  return (
    <div className="portal-shell" role="status" aria-busy="true" aria-label={label}>
      <header className="portal-mobile-bar">
        <Skeleton className="h-5 w-28 bg-white/20" />
      </header>
      <aside className="portal-sidebar" aria-hidden>
        <Skeleton className="h-6 w-32 bg-white/20" />
        <Skeleton className="h-3 w-20 bg-white/15" />
        {Array.from({ length: 8 }).map((_, index) => (
          <Skeleton key={index} className="h-9 w-full bg-white/10" />
        ))}
      </aside>
      <main className="portal-main">
        <Skeleton className="h-8 w-40 max-w-full" />
        <Skeleton className="mt-3 h-4 w-64 max-w-full" />
        <div className="mt-6">
          <BaySkeleton />
        </div>
      </main>
    </div>
  );
}

export { BaySkeleton, ConsoleSkeleton, FactSkeleton, LinesSkeleton, Skeleton, StatSkeleton };
