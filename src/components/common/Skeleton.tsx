/** Matching-geometry skeleton placeholders preventing layout shift during loads. */
export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading inventory table"
      className="overflow-hidden rounded-lg border border-[#E2E6EC] bg-white"
    >
      <div className="h-10 border-b border-[#E2E6EC] bg-[#F7F8FA]" />
      <div className="divide-y divide-[#E2E6EC]">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="h-4 w-44 animate-pulse rounded bg-[#E9EEF3]" />
            <div className="h-4 w-24 animate-pulse rounded bg-[#E9EEF3]" />
            <div className="hidden h-4 w-20 animate-pulse rounded bg-[#E9EEF3] sm:block" />
            <div className="h-4 w-16 animate-pulse rounded bg-[#E9EEF3]" />
          </div>
        ))}
      </div>
      <span className="sr-only">Loading table rows...</span>
    </div>
  );
}

/** Matching skeleton placeholder for lazy-loaded Recharts visualizations. */
export function ChartSkeleton({ label = 'Loading chart' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="flex h-72 flex-col justify-between rounded-lg border border-[#E2E6EC] bg-white p-5"
    >
      <div className="flex items-center justify-between">
        <div className="h-4 w-48 animate-pulse rounded bg-[#E9EEF3]" />
        <div className="h-4 w-24 animate-pulse rounded bg-[#E9EEF3]" />
      </div>
      <div className="grid h-44 grid-cols-12 items-end gap-2 pt-4">
        {[35, 50, 42, 68, 62, 55, 48, 72, 65, 58, 40, 30].map((height, idx) => (
          <div
            key={idx}
            style={{ height: `${height}%` }}
            className="animate-pulse rounded-t bg-[#E9EEF3]"
          />
        ))}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** Matching page-level skeleton used as route Suspense fallback. */
export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading view" className="space-y-6">
      <div className="h-7 w-64 animate-pulse rounded bg-[#E9EEF3]" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-lg border border-[#E2E6EC] bg-white" />
        ))}
      </div>
      <TableSkeleton rows={5} />
      <span className="sr-only">Loading page content...</span>
    </div>
  );
}
