export default function EmptyState({ text }: { text: string }) {
  return <p className="rounded-xl border border-dashed border-neutral-200 p-8 text-center text-neutral-600">{text}</p>;
}
