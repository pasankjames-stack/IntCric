"use client";

import { useState } from "react";
import type { NewsItem } from "@/lib/types";
import { useFavourites } from "@/lib/useFavourites";
import NewsCard from "./NewsCard";
import EmptyState from "./EmptyState";

// News with a "My teams / All" toggle.
export default function NewsList({ items, showToggle = true }: { items: NewsItem[]; showToggle?: boolean }) {
  const { favourites } = useFavourites();
  const [mine, setMine] = useState(false);
  const shown = mine ? items.filter((n) => n.teams.some((t) => favourites.includes(t))) : items;

  return (
    <div>
      {showToggle && (
        <div className="mb-4 flex gap-2">
          {[
            { label: "All Test nations", value: false },
            { label: "★ My teams", value: true },
          ].map((o) => (
            <button
              key={o.label}
              type="button"
              onClick={() => setMine(o.value)}
              className={`min-h-10 rounded-full px-4 text-sm font-semibold ${
                mine === o.value ? "bg-emerald-500 text-slate-950" : "bg-slate-800 text-slate-300"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
      {shown.length === 0 ? (
        <EmptyState text="No news right now." />
      ) : (
        <div className="space-y-3">
          {shown.map((n) => (
            <NewsCard key={n.link} item={n} />
          ))}
        </div>
      )}
    </div>
  );
}
