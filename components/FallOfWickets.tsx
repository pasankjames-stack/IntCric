export default function FallOfWickets({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h4 className="mb-1 text-xs font-semibold uppercase text-neutral-500">Fall of wickets</h4>
      <p className="text-sm leading-relaxed text-neutral-300">{items.join(" · ")}</p>
    </div>
  );
}
