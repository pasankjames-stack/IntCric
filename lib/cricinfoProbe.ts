// Diagnostics only (/api/debug?cricinfo=1): checks, from the deployed app, which public
// sources can tell us ESPNcricinfo's own match numbers, so the "Full scorecard" button can
// link straight to the right page. Costs no CricketData requests.
import "server-only";

const SOURCES: { name: string; url: string }[] = [
  { name: "Cricinfo live-scores RSS", url: "https://static.cricinfo.com/rss/livescores.xml" },
  { name: "Cricinfo live-scores RSS (http)", url: "http://static.cricinfo.com/rss/livescores.xml" },
  { name: "Cricinfo site data (current matches)", url: "https://hs-consumer-api.espncricinfo.com/v1/pages/matches/current?lang=en&latest=true" },
  { name: "ESPN cricket scorepanel", url: "https://site.web.api.espn.com/apis/site/v2/sports/cricket/scorepanel" },
];

export async function probeCricinfoSources() {
  return Promise.all(
    SOURCES.map(async (source) => {
      const started = Date.now();
      try {
        const res = await fetch(source.url, {
          cache: "no-store",
          headers: { "User-Agent": "Mozilla/5.0 (compatible; IntCric/1.0)", Accept: "*/*" },
          signal: AbortSignal.timeout(6000),
        });
        const body = await res.text();
        // Anything that looks like an ESPNcricinfo match number.
        const matchIds = [
          ...new Set(
            [...body.matchAll(/match\/(\d{6,8})|"objectId"\s*:\s*(\d{6,8})|[a-z0-9-]+-(\d{6,8})\/(?:live-cricket-score|full-scorecard)/g)].map(
              (m) => m[1] ?? m[2] ?? m[3],
            ),
          ),
        ];
        return {
          source: source.name,
          url: source.url,
          status: res.status,
          contentType: res.headers.get("content-type"),
          bytes: body.length,
          ms: Date.now() - started,
          matchIdsFound: matchIds.length,
          sampleMatchIds: matchIds.slice(0, 10),
          sample: body.slice(0, 1200),
        };
      } catch (e) {
        return { source: source.name, url: source.url, error: e instanceof Error ? `${e.name}: ${e.message}` : String(e), ms: Date.now() - started };
      }
    }),
  );
}

// /api/debug?cricinfo=2: for a few matches in ESPNcricinfo's live-scores feed, show where
// the old-style match address leads, and what ESPN's scorepanel holds for the same match
// (looking for the series number / full ESPNcricinfo link).
export async function probeCricinfoLinks() {
  const rss = await fetch("https://static.cricinfo.com/rss/livescores.xml", { cache: "no-store" }).then((r) => r.text());
  const ids = [...new Set([...rss.matchAll(/match\/(\d{6,8})\.html/g)].map((m) => m[1]))].slice(0, 3);
  const titles = [...rss.matchAll(/<title>([^<]+)<\/title>/g)].map((m) => m[1]).slice(1, 4);

  const panelText = await fetch("https://site.web.api.espn.com/apis/site/v2/sports/cricket/scorepanel", { cache: "no-store" })
    .then((r) => r.text())
    .catch((e) => `error: ${e}`);

  const ua = { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1" };
  return Promise.all(
    ids.map(async (id, i) => {
      // 1. Old-style address: follow redirects one step at a time.
      const hops: { url: string; status?: number; location?: string | null; error?: string }[] = [];
      let url = `https://www.espncricinfo.com/ci/engine/match/${id}.html`;
      for (let n = 0; n < 5 && url; n++) {
        try {
          const res = await fetch(url, { redirect: "manual", cache: "no-store", headers: ua, signal: AbortSignal.timeout(5000) });
          const location = res.headers.get("location");
          hops.push({ url, status: res.status, location });
          url = location ? new URL(location, url).toString() : "";
        } catch (e) {
          hops.push({ url, error: String(e) });
          url = "";
        }
      }
      // 2. Where this match number appears in ESPN's scorepanel, with surrounding text.
      const at = panelText.indexOf(`"${id}"`);
      const panelSnippet = at >= 0 ? panelText.slice(Math.max(0, at - 600), at + 1400) : null;
      const linksNearby = at >= 0 ? [...panelText.slice(Math.max(0, at - 3000), at + 6000).matchAll(/https?:\/\/[^"]*(?:espncricinfo|espn\.com)[^"]*/g)].map((m) => m[0]).slice(0, 8) : [];
      return { cricinfoId: id, rssTitle: titles[i] ?? null, oldAddress: hops, foundInEspnPanel: at >= 0, linksNearby, panelSnippet };
    }),
  );
}

// /api/debug?espn=1: does ESPN's own match data include full scorecards (batting,
// bowling, dismissals)? If so, the app could show the scorecard itself.
// Uses no CricketData requests.
type AnyObj = Record<string, unknown>;
const keysOf = (x: unknown) => (x && typeof x === "object" ? Object.keys(x as AnyObj) : []);
const clip = (x: unknown, n = 1500) => (x === undefined ? null : JSON.stringify(x).slice(0, n));

export async function probeEspnScorecards() {
  const panel = (await fetch("https://site.web.api.espn.com/apis/site/v2/sports/cricket/scorepanel", { cache: "no-store" }).then((r) => r.json())) as {
    scores?: { events?: AnyObj[] }[];
  };
  const events = (panel.scores ?? []).flatMap((g) => g.events ?? []);
  const summary = events.slice(0, 40).map((e) => {
    const comp = ((e.competitions as AnyObj[]) ?? [])[0] ?? {};
    return {
      id: e.id,
      leagueId: e.leagueId,
      name: e.name,
      description: e.description,
      date: e.date,
      class: comp.class,
      teams: ((comp.competitors as AnyObj[]) ?? []).map((c) => (c.team as AnyObj)?.displayName),
      state: ((e.status as AnyObj)?.type as AnyObj)?.state,
      links: ((e.links as AnyObj[]) ?? []).map((l) => l.href),
    };
  });

  // Prefer a live or finished Test / first-class match, then any started match.
  const isLong = (s: (typeof summary)[number]) => /test|first/i.test(JSON.stringify(s.class ?? ""));
  const pick =
    summary.find((s) => isLong(s) && s.state === "in") ??
    summary.find((s) => isLong(s) && s.state === "post") ??
    summary.find((s) => s.state === "in" || s.state === "post");

  const tries: AnyObj[] = [];
  if (pick) {
    for (const base of ["https://site.web.api.espn.com/apis/site/v2", "https://site.api.espn.com/apis/site/v2"]) {
      const url = `${base}/sports/cricket/${pick.leagueId}/summary?event=${pick.id}`;
      try {
        const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
        const text = await res.text();
        let json: AnyObj = {};
        try {
          json = JSON.parse(text);
        } catch {}
        const rosters = (json.rosters as AnyObj[]) ?? [];
        const firstPlayer = ((rosters[0]?.roster as AnyObj[]) ?? [])[0];
        const matchcards = json.matchcards as AnyObj[] | undefined;
        tries.push({
          url,
          status: res.status,
          bytes: text.length,
          topLevelKeys: keysOf(json),
          headerSample: clip(json.header, 800),
          rosterTeams: rosters.length,
          playersInFirstRoster: ((rosters[0]?.roster as AnyObj[]) ?? []).length,
          firstPlayerKeys: keysOf(firstPlayer),
          firstPlayerSample: clip(firstPlayer, 2500),
          matchcardsCount: Array.isArray(matchcards) ? matchcards.length : null,
          matchcardsSample: clip(matchcards?.[0], 2500),
          notesSample: clip(json.notes, 500),
        });
        if (res.ok) break;
      } catch (e) {
        tries.push({ url, error: String(e) });
      }
    }
  }
  return { eventsInPanel: events.length, events: summary, picked: pick ?? null, summaryApi: tries };
}

// /api/debug?espn=fixture: a cut-down copy of one real ESPN match summary, used as the
// test fixture for the in-app scorecard (lib/espn.ts). Keeps every player's per-innings
// batting and bowling data; drops photos, links and media to keep it small.
// Shrinks ESPN JSON for pasting: drops links/refs/ids, and turns stat lists
// [{name, value, displayValue}] into { name: displayValue }.
function compact(x: unknown): unknown {
  if (Array.isArray(x)) {
    if (x.length && x.every((s) => s && typeof s === "object" && "name" in s && "displayValue" in s)) {
      return Object.fromEntries((x as AnyObj[]).map((s) => [s.name, s.displayValue]));
    }
    return x.map(compact);
  }
  if (x && typeof x === "object") {
    return Object.fromEntries(
      Object.entries(x as AnyObj)
        .filter(([k]) => !["$ref", "href", "links", "headshot", "media", "uid", "guid", "mediaId"].includes(k))
        .map(([k, v]) => [k, compact(v)]),
    );
  }
  return x;
}

export async function probeEspnFixture() {
  const probe = await probeEspnScorecards();
  const pick = probe.picked;
  if (!pick) return { error: "No live or finished match in ESPN's list right now" };
  const url = `https://site.web.api.espn.com/apis/site/v2/sports/cricket/${pick.leagueId}/summary?event=${pick.id}`;
  const json = (await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) }).then((r) => r.json())) as AnyObj;
  const header = json.header as AnyObj | undefined;
  const competition = ((header?.competitions as AnyObj[]) ?? [])[0] ?? {};
  const rosters = ((json.rosters as AnyObj[]) ?? []).map((r) => ({
    homeAway: r.homeAway,
    team: { displayName: (r.team as AnyObj)?.displayName, abbreviation: (r.team as AnyObj)?.abbreviation },
    roster: ((r.roster as AnyObj[]) ?? []).map((p) => {
      const a = (p.athlete as AnyObj) ?? {};
      return {
        captain: p.captain,
        athlete: { id: a.id, displayName: a.displayName, battingName: a.battingName, fieldingName: a.fieldingName, shortName: a.shortName },
        linescores: compact(p.linescores),
      };
    }),
  }));
  return {
    event: pick,
    url,
    header: {
      id: header?.id,
      description: header?.description,
      competitors: ((competition.competitors as AnyObj[]) ?? []).map((c) => ({
        homeAway: c.homeAway,
        order: c.order,
        team: { displayName: (c.team as AnyObj)?.displayName },
        score: c.score,
        linescores: compact(c.linescores),
      })),
      status: competition.status,
    },
    notes: json.notes,
    matchcards: compact(json.matchcards),
    rosters,
  };
}

// /api/debug?espn=check: two questions about ESPN's data, answered from the live app.
// 1. Why bowling rows might be missing: our mapped innings (row counts) for the picked
//    live match, plus one bowling-side player's entry exactly as ESPN sends it (raw).
// 2. Whether ESPN can list older matches by date (for scorecards on Results).
export async function probeEspnCheck() {
  const { mapSummary } = await import("./espnScorecard");
  const probe = await probeEspnScorecards();
  const pick = probe.picked;
  let mapped: unknown = null;
  let rawBowlerEntry: unknown = null;
  if (pick) {
    const url = `https://site.web.api.espn.com/apis/site/v2/sports/cricket/${pick.leagueId}/summary?event=${pick.id}`;
    const json = (await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) }).then((r) => r.json())) as AnyObj;
    const sc = mapSummary(json);
    mapped = sc?.innings.map((i) => ({ title: i.title, total: i.total, battingRows: i.batting.length, bowlingRows: i.bowling.length })) ?? "mapSummary returned undefined";
    // First player with a "bowling" key in any innings, raw.
    for (const r of (json.rosters as AnyObj[]) ?? []) {
      for (const p of (r.roster as AnyObj[]) ?? []) {
        for (const l of (p.linescores as AnyObj[]) ?? []) {
          const inner = (l.linescores as AnyObj[]) ?? [];
          // A real bowler: an entry that bowled at least one ball.
          if (inner.some((e) => /"name":"balls","value":[1-9]/.test(JSON.stringify(e)) && JSON.stringify(e).includes('"conceded"'))) {
            rawBowlerEntry = { team: (r.team as AnyObj)?.displayName, player: (p.athlete as AnyObj)?.displayName, period: l.period, entries: JSON.stringify(inner).slice(0, 3000) };
            break;
          }
        }
        if (rawBowlerEntry) break;
      }
      if (rawBowlerEntry) break;
    }
  }

  // Older matches by date: try a few ESPN URL shapes for a date 5 days ago.
  const d = new Date(Date.now() - 5 * 864e5);
  const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
  const base = "https://site.web.api.espn.com/apis/site/v2/sports/cricket";
  const urls = [
    `${base}/scorepanel?dates=${ymd}`,
    `${base}/scorepanel?date=${ymd}`,
    `${base}/scoreboard?dates=${ymd}`,
    `${base}/8043/scoreboard?dates=${ymd}`,
    `${base}/8043/scoreboard`,
  ];
  const byDate = await Promise.all(
    urls.map(async (url) => {
      try {
        const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
        const json = (await res.json().catch(() => ({}))) as AnyObj;
        const events = [
          ...(((json.scores as AnyObj[]) ?? []).flatMap((g) => (g.events as AnyObj[]) ?? [])),
          ...(((json.events as AnyObj[]) ?? [])),
        ];
        return { url, status: res.status, events: events.length, sample: events.slice(0, 8).map((e) => `${e.id} · ${e.name} · ${e.date}`) };
      } catch (e) {
        return { url, error: String(e) };
      }
    }),
  );
  // Bowling/batting row counts for every current Test / ODI / first-class match (max 8).
  const relevant = probe.events
    .filter((e) => /first-class|odi|test/i.test(String((e.class as AnyObj | undefined)?.generalClassCard ?? "")) && (e.state === "in" || e.state === "post"))
    .slice(0, 8);
  const allMatches = await Promise.all(
    relevant.map(async (e) => {
      try {
        const json = await fetch(`https://site.web.api.espn.com/apis/site/v2/sports/cricket/${e.leagueId}/summary?event=${e.id}`, {
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        }).then((r) => r.json());
        const sc = mapSummary(json);
        return {
          event: `${e.id} · ${e.name} · ${(e.class as AnyObj | undefined)?.generalClassCard}`,
          innings: sc?.innings.map((i) => `${i.title}: ${i.batting.length} batting, ${i.bowling.length} bowling`) ?? "no scorecard",
        };
      } catch (err) {
        return { event: `${e.id} · ${e.name}`, error: String(err) };
      }
    }),
  );
  return { picked: pick ? `${pick.id} ${pick.name}` : null, mapped, allMatches, rawBowlerEntry, byDate };
}
