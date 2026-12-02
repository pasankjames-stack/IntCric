"use client";

import type { Format } from "@/lib/types";

export type FormatChoice = "All" | Format;
const CHOICES: FormatChoice[] = ["All", "Test", "ODI", "First-class"];

export default function FormatFilter({ value, onChange }: { value: FormatChoice; onChange: (f: FormatChoice) => void }) {
  return (
    <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1">
      {CHOICES.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${
            value === c ? "bg-emerald-500 text-slate-950" : "bg-slate-800 text-slate-300"
          }`}
        >
          {c}
        </button>
      ))}
    </div>
  );
}
