// Pure helpers for fresh-or-last-good data and date lists. No network.
import type { EspnEvent } from "./espnMatch";

export const STALE_AFTER_MS = 10 * 60 * 1000;
export type Saved<T> = { value: T; fetchedAt: number };

// Runs both at once. Fresh wins when it succeeds; otherwise the last good copy, with
// staleSince when it is older than STALE_AFTER_MS. Error when both fail.
export async function freshOrLastGood<T>(
  fresh: () => Promise<T>,
  lastGood: () => Promise<Saved<T>>,
  now: number = Date.now(),
): Promise<{ value: T; staleSince?: string } | { error: string }> {
  const [f, l] = await Promise.allSettled([fresh(), lastGood()]);
  if (f.status === "fulfilled") return { value: f.value };
  if (l.status === "fulfilled") {
    const { value, fetchedAt } = l.value;
    return now - fetchedAt > STALE_AFTER_MS ? { value, staleSince: new Date(fetchedAt).toISOString() } : { value };
  }
  return { error: f.reason instanceof Error ? f.reason.message : "ESPN unavailable" };
}

// Merges event lists; the first copy of each id wins.
export function collectEvents(lists: EspnEvent[][]): EspnEvent[] {
  const seen = new Set<string>();
  const out: EspnEvent[] = [];
  for (const ev of lists.flat()) {
    if (seen.has(ev.id)) continue;
    seen.add(ev.id);
    out.push(ev);
  }
  return out;
}

// UTC YYYYMMDD strings starting at `start`: |days| dates, forwards for positive days
// and backwards for negative.
export function datesFrom(start: number, days: number): string[] {
  const step = days < 0 ? -1 : 1;
  return Array.from({ length: Math.abs(days) }, (_, i) =>
    new Date(start + step * i * 86_400_000).toISOString().slice(0, 10).replace(/-/g, ""),
  );
}

// Like Promise.all(items.map(fn)) but with at most `limit` calls running at once.
export async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
