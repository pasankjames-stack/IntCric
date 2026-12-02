import type { NewsItem } from "@/lib/types";
import { timeAgo } from "@/lib/time";

// The latest headline on the front page, with the story's photo if the feed has one.
// Tapping it opens the full article on the publisher's site.
export default function HeadlineCard({ item }: { item: NewsItem }) {
  return (
    <a
      href={item.link}
      target="_blank"
      rel="noopener noreferrer"
      className="mb-4 flex items-center gap-3 rounded-2xl border border-neutral-200 p-3 active:bg-neutral-100"
    >
      {item.image && (
        // eslint-disable-next-line @next/next/no-img-element -- remote feed images, shown as-is
        <img
          src={item.image}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="h-20 w-20 shrink-0 rounded-xl bg-neutral-100 object-cover"
        />
      )}
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Latest news</p>
        <h2 className="mt-0.5 line-clamp-3 text-base font-semibold leading-snug">{item.title}</h2>
        <p className="mt-1 text-xs text-neutral-500">
          {item.source} · {timeAgo(item.published)}
        </p>
      </div>
    </a>
  );
}
