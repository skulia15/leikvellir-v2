import { PlaygroundListSkeleton } from "./playground-card-skeleton";

function ShimmerBlock({ className }: { className?: string }) {
  return <div className={`animate-shimmer rounded-md ${className ?? ""}`} />;
}

/**
 * Placeholder for the map-first home page. Rendered by `app/loading.tsx`, which
 * is the Suspense boundary that lets the shell stream before `getAll` resolves.
 *
 * The real layout switches on a JS `isMobile` check; here we use the equivalent
 * `md` breakpoint so nothing has to be measured before paint.
 */
export function HomeSkeleton() {
  return (
    <div className="relative flex" style={{ height: "calc(100vh - 4rem)" }}>
      {/* Desktop sidebar — mirrors the 420px list column */}
      <div className="relative z-10 hidden w-[420px] flex-shrink-0 overflow-hidden bg-card shadow-lg md:block">
        <div className="border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ShimmerBlock className="h-5 w-8 rounded-full" />
            <ShimmerBlock className="h-4 w-40" />
          </div>
        </div>
        {/* Filter pill row */}
        <div className="flex flex-wrap gap-2 px-4 py-3">
          <ShimmerBlock className="h-8 w-24 rounded-full" />
          <ShimmerBlock className="h-8 w-20 rounded-full" />
          <ShimmerBlock className="h-8 w-28 rounded-full" />
        </div>
        <div className="px-4 pb-4">
          <PlaygroundListSkeleton count={6} />
        </div>
      </div>

      {/* Map area */}
      <div className="relative flex-1 animate-pulse bg-muted" />

      {/* Mobile search and filter chips over the map */}
      <div className="absolute inset-x-3 top-3 space-y-2 md:hidden">
        <ShimmerBlock className="h-12 rounded-full" />
        <div className="flex gap-2">
          <ShimmerBlock className="h-11 w-40 rounded-full" />
          <ShimmerBlock className="h-11 w-24 rounded-full" />
        </div>
      </div>
    </div>
  );
}
