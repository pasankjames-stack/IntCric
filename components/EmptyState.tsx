export default function EmptyState({ text }: { text: string }) {
  return <p className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-slate-400">{text}</p>;
}
