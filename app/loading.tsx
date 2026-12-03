import SkeletonCard from "@/components/SkeletonCard";

// Shown instantly while any page loads, so a tap never looks frozen.
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="mb-3 animate-pulse">
        <div className="h-7 w-28 rounded bg-neutral-200" />
        <div className="mt-2 h-4 w-48 rounded bg-neutral-100" />
      </div>
      <div className="space-y-2">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
    </div>
  );
}
