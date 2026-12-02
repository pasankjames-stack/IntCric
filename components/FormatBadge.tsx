import type { Format } from "@/lib/types";

const STYLES: Record<Format, string> = {
  Test: "bg-black text-white",
  ODI: "ring-1 ring-inset ring-black text-black",
  "First-class": "bg-neutral-200 text-neutral-800",
};

// Shows the match number when we know it ("2nd Test", "Only Test", "1st ODI"),
// otherwise just the format.
export default function FormatBadge({ format, label }: { format: Format; label?: string }) {
  return (
    <span className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-bold ${label ? "" : "uppercase tracking-wide"} ${STYLES[format]}`}>
      {label ?? format}
    </span>
  );
}
