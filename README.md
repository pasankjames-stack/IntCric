# IntCric

A mobile-first web app for following **men's Test, ODI and first-class cricket** from the
12 Test-playing nations, with live scorecards, fixtures, results and a news hub.

Built with Next.js (App Router), TypeScript and Tailwind CSS. It's installable as a PWA,
so you can add it to your phone's home screen.

## What it shows

- **Live**: fits on one phone screen. The top 3 live matches (Tests first, then ODIs, then first-class; favourite teams first within each), each showing the match number ("2nd Test"), ground and day, the scores, and a line with the session and the state of the game ("Stumps · New Zealand lead by 129 runs"). LIVE changes to STUMPS, LUNCH, TEA or INNINGS BREAK during breaks. A link shows all live matches. Below: the 3 latest headlines with photos. Refreshes every 2 minutes while open.
- **Fixtures**: the next 4 months, in New Zealand time (Pacific/Auckland).
- **Results**: the last 14 days.
- **Match**: innings totals on the free plan; the full scorecard (batting, bowling, fall of wickets) on a paid plan.
- **News**: headlines from public cricket RSS feeds, filtered to Test and ODI stories about Test nations.
- **Teams**: tap ★ to choose favourites (saved on your phone). Each Test nation has its own page with its matches and news.

Scope:

- Tests and first-class matches are shown only when they involve the Test nations or their domestic first-class competitions.
- ODIs are shown when at least one side is a Test nation.
- T20s and women's cricket are filtered out.

## Setup

```bash
npm install
cp .env.example .env.local   # then add your key (optional, see below)
npm run dev                  # http://localhost:3000
```

### Environment variables

| Name              | Required | What it is                                                  |
| ----------------- | -------- | ----------------------------------------------------------- |
| `CRICKET_API_KEY` | No       | API key from [cricketdata.org](https://cricketdata.org/). Without it the app uses built-in **mock data** and shows a "Demo data" badge. |
| `CRICKET_FULL_SCORECARD` | No   | Set to `true` only if you have a **paid** CricketData plan. It turns on the full batting and bowling scorecard. On the free plan the match page shows innings totals only, because the scorecard is a paid "Fantasy" API. |

News doesn't need a key: it reads public RSS feeds. If those can't be reached and there's no key, demo headlines are shown.

The key is only ever read on the server (in `lib/cricket.ts`, called from route handlers and
server components). It is never sent to the browser.

### Staying inside the free tier

CricketData's free plan allows about **100 requests a day**, so the app caches on the server:

| Data                    | Cache       |
| ----------------------- | ----------- |
| Live scores, every innings (`currentMatches`) | 2 minutes   |
| Fixtures and results list (`cricScore`) | 8 hours     |
| Series lists (`series`, 4 pages) | 24 hours |
| Each relevant series or season (`series_info`, up to 25) | 48 hours |
| Live match page         | uses the live scores above (no extra request) |
| Finished scorecard      | 24 hours    |
| News feeds              | 30 minutes  |

That's roughly 1 request every 2 minutes while a Live or live match page is open, plus a
handful a day for the fixtures and results lists: about 3 hours of watching live scores a
day on the free plan, or many quick checks (about 1 request each).

Finished Test and first-class matches keep all their innings: the app remembers them in the
server cache, because the live feed drops a match a day or two after it ends. If a result
still only has its latest scores, the Results page looks it up once with the free
`match_info` API and remembers it (one request per match, once). Only a few of these happen
per page load (see below), so a long Results list fills in over a few visits.

The Live page shows how many requests have been used today (e.g. "42/100 requests today")
under its heading. The figures come with each live-scores response, so this costs no extra
requests. It turns red at 80%.

To avoid bursts (CricketData blocks the key for 15 minutes after too many requests), each
page load makes at most 3 new requests for slow-changing data (series lists, older results,
unlabelled matches); everything fetched is stored, so long lists fill in over a few visits.
If CricketData says the key is blocked or the daily limit is reached, the app stops calling
it for 15 minutes and shows the last saved data.

The cache is shared by everyone using the app, and it only refreshes when someone opens a page.
If the daily limit is hit, the app keeps showing the last data it fetched.

## Deploying to Vercel

1. Push this repo to GitHub (the `main` branch).
2. Go to [vercel.com/new](https://vercel.com/new), sign in with GitHub and **Import** the repo.
   Vercel detects Next.js automatically, so leave the build settings as they are.
3. Under **Environment Variables**, add `CRICKET_API_KEY` with your key.
4. Click **Deploy**. From then on, every push to `main` redeploys automatically.

If you add or change the key later, go to **Project → Settings → Environment Variables**, then
**Deployments → ⋯ → Redeploy**.

## Project layout

```
app/            pages and API routes (one folder per page)
components/     UI components (one per file)
lib/types.ts    the app's own data shapes
lib/cricket.ts  the ONLY place that talks to the cricket API (swap providers here)
lib/news.ts     news feeds and filtering
lib/teams.ts    the Test nations and their name variants
lib/competitions.ts  domestic first-class competitions to include
lib/mock.ts     mock data used when there's no API key
public/icons/   PWA icons
```

Common edits:

- **Default favourite teams**: `lib/favourites.ts`
- **Add or remove a first-class competition**: `lib/competitions.ts`
- **Add a news feed**: `lib/news.ts` (the `FEEDS` list)
- **Cache times**: the constants at the top of `lib/cricket.ts`
