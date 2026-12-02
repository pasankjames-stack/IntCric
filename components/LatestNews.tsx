import Link from "next/link";
import type { NewsItem } from "@/lib/types";
import { timeAgo } from "@/lib/time";

// The latest headlines on the front page, each with its photo when there is one.
// Tapping a headline opens the article on the publisher's site.
export default function LatestNews({ items }: { items: NewsItem[] }) {
  if (items.length === 0) return null;
  return (
    <section>
      <div className="mb-1 flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">Latest news</h2>
        <Link href="/news" className="flex min-h-9 items-center text-sm font-semibold text-neutral-600">
          More news →
        </Link>
      </div>
      <div className="divide-y divide-neutral-200 rounded-2xl border border-neutral-200">
        {items.map((item) => (
          <a
            key={item.link}
            href={item.link}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 px-3 py-2 first:rounded-t-2xl last:rounded-b-2xl active:bg-neutral-100"
          >
            {item.image && (
              // eslint-disable-next-line @next/next/no-img-element -- remote feed images, shown as-is
              <img
                src={item.image}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                className="h-10 w-10 shrink-0 rounded-lg bg-neutral-100 object-cover"
              />
            )}
            <div className="min-w-0">
              <h3 className="line-clamp-1 text-[15px] font-semibold leading-tight">{item.title}</h3>
              <p className="mt-0.5 text-xs text-neutral-500">
                {item.source} · {timeAgo(item.published)}
              </p>
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}
