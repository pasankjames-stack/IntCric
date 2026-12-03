// A grey placeholder card shown while a page or section loads.
export default function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <div className="animate-pulse rounded-2xl border border-neutral-200 bg-neutral-50 px-3.5 py-3">
      <div className="mb-2 h-4 w-1/3 rounded bg-neutral-200" />
      {Array.from({ length: lines - 1 }, (_, i) => (
        <div key={i} className="mt-2 flex justify-between gap-4">
          <div className="h-4 w-2/5 rounded bg-neutral-200" />
          <div className="h-4 w-1/4 rounded bg-neutral-200" />
        </div>
      ))}
    </div>
  );
}
