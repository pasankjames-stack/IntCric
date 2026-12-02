import type { Format } from "@/lib/types";

const STYLES: Record<Format, string> = {
  Test: "bg-white text-black",
  ODI: "ring-1 ring-inset ring-white text-white",
  "First-class": "bg-neutral-700 text-neutral-200",
};

export default function FormatBadge({ format }: { format: Format }) {
  return <span className={`rounded px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${STYLES[format]}`}>{format}</span>;
}
