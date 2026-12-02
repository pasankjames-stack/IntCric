import type { Format } from "@/lib/types";

const STYLES: Record<Format, string> = {
  Test: "bg-slate-100 text-slate-900",
  ODI: "bg-sky-500/20 text-sky-300",
  "First-class": "bg-violet-500/20 text-violet-300",
};

export default function FormatBadge({ format }: { format: Format }) {
  return <span className={`rounded px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${STYLES[format]}`}>{format}</span>;
}
