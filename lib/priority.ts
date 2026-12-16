// Live page order: national Sri Lanka / New Zealand first. Pure; tested in priority.test.ts.
import type { Match } from "./types";

export const PRIORITY_TEAMS = ["Sri Lanka", "New Zealand"];

// True when one of the match's teams is exactly a priority national side (no "A" or domestic sides).
export function isPriority(m: Match): boolean {
  return m.teams.some((t) => PRIORITY_TEAMS.includes(t.name));
}

// 0 SL/NZ Test, 1 other Test, 2 SL/NZ ODI, 3 other ODI, 4 first-class.
export function liveGroup(m: Match): number {
  if (m.format === "Test") return isPriority(m) ? 0 : 1;
  if (m.format === "ODI") return isPriority(m) ? 2 : 3;
  return 4;
}

// Returns a new array: by group, fresh before stale within a group, then earliest start first.
export function sortLive(ms: Match[]): Match[] {
  return [...ms].sort((a, b) => {
    const byGroup = liveGroup(a) - liveGroup(b);
    if (byGroup !== 0) return byGroup;
    const byStale = Number(a.staleSince !== undefined) - Number(b.staleSince !== undefined);
    if (byStale !== 0) return byStale;
    return Date.parse(a.startTime) - Date.parse(b.startTime);
  });
}
