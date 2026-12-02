import type { NewsItem } from "@/lib/types";
import { timeAgo } from "@/lib/time";

export default function NewsCard({ item }: { item: NewsItem }) {
  return (
    <a
      href={item.link}
      target="_blank"
      rel="noopener noreferrer"
      className="block rounded-2xl border border-neutral-800 bg-neutral-900 p-4 active:bg-neutral-800"
    >
      <h3 className="text-base font-semibold leading-snug">{item.title}</h3>
      {item.summary && <p className="mt-1 line-clamp-2 text-sm text-neutral-400">{item.summary}</p>}
      <p className="mt-2 text-xs text-neutral-500">
        {item.source} · {timeAgo(item.published)}
        {item.teams.length > 0 && ` · ${item.teams.join(", ")}`}
      </p>
    </a>
  );
}
