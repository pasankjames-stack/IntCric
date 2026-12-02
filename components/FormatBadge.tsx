import type { Format } from "@/lib/types";

const STYLES: Record<Format, string> = {
  Test: "bg-black text-white",
  ODI: "ring-1 ring-inset ring-black text-black",
  "First-class": "bg-neutral-200 text-neutral-800",
};

export default function FormatBadge({ format }: { format: Format }) {
  return <span className={`rounded px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${STYLES[format]}`}>{format}</span>;
}
