// Placeholder for the Latest news section while it loads.
export default function LatestNewsSkeleton() {
  return (
    <section aria-busy="true" className="animate-pulse">
      <div className="mb-1 flex min-h-9 items-center">
        <div className="h-4 w-28 rounded bg-neutral-200" />
      </div>
      <div className="divide-y divide-neutral-200 rounded-2xl border border-neutral-200">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3 px-3 py-2">
            <div className="h-10 w-10 shrink-0 rounded-lg bg-neutral-200" />
            <div className="flex-1">
              <div className="h-4 w-4/5 rounded bg-neutral-200" />
              <div className="mt-1.5 h-3 w-1/3 rounded bg-neutral-100" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
