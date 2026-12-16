# IntCric

A mobile-first web app for following **men's Test, ODI and first-class cricket** from the
12 Test-playing nations, with live scorecards, fixtures, results and a news hub.

Built with Next.js (App Router), TypeScript and Tailwind CSS. It's installable as a PWA,
so you can add it to your phone's home screen.

## What it shows

- **Live**: fits on one phone screen. The top 3 live matches, each showing the match number ("2nd Test"), ground and day, the scores, and a line with the session and the state of the game ("Stumps · New Zealand lead by 129 runs"). The matches are ordered in these groups:
  1. Sri Lanka or New Zealand Tests
  2. other Tests
  3. Sri Lanka or New Zealand ODIs
  4. other ODIs
  5. first-class games

  Within each group the earliest start comes first. LIVE changes to STUMPS, LUNCH, TEA or INNINGS BREAK during breaks. A link shows all live matches. Below: the 3 latest headlines with photos. Refreshes every 2 minutes while open.
- **Fixtures**: the next 4 months, in New Zealand time (Pacific/Auckland).
- **Results**: the last 14 days.
- **Match**: the innings totals and the full scorecard (batting, bowling, fall of wickets).
- **News**: headlines from public cricket RSS feeds, filtered to Test and ODI stories about Test nations.

Scope:

- All men's Test matches are shown.
- ODIs are shown when at least one side is a Test nation.
- First-class matches are shown when they involve England, Australia, New Zealand, Sri Lanka,
  South Africa, West Indies, India or Pakistan.
- T20s, List A (other one-day) games and women's cricket are filtered out.

## Where the data comes from

All match data comes from **ESPN's public cricket pages**. There is no API key and no account
to sign up for, and nothing to pay for.

- **Live and match pages** check ESPN again every time someone opens them, so the scores are
  as current as ESPN's own. If ESPN can't be reached, the app shows the last copy it saw,
  marked "As of" with the time. If it has never managed to reach ESPN, the page shows a short
  error note instead.
- **Fixtures and Results** are rebuilt at most every 5 minutes, so opening them is quick and
  doesn't hit ESPN every time.
- **News** comes from the RSS feeds of ESPNcricinfo, BBC Sport and The Guardian. It's
  refreshed every 30 minutes.

## Setup

```bash
npm install
cp .env.example .env.local   # optional, see below
npm run dev                  # http://localhost:3000
```

### Environment variables

None are needed. The app works with no environment variables at all.

| Name           | Required | What it is                                                                 |
| -------------- | -------- | -------------------------------------------------------------------------- |
| `ESPN_API_BASE` | No      | Only for testing. It points the app at a different ESPN address (for example a fake server on your own computer). Leave it unset in normal use. |

If you have an old `CRICKET_API_KEY` set on Vercel, it's no longer used. You can delete it
(and `CRICKET_FULL_SCORECARD`) from **Project → Settings → Environment Variables**.

## Checking the data

Open `/api/debug` on the app (for example `https://your-app.vercel.app/api/debug`) to see
every match ESPN listed for today and the current games, and whether the app kept or dropped
each one and why. To look for one team, add `?q=`, for example `/api/debug?q=sri%20lanka`.

`/api/debug?news=1` shows the news feeds and what was found in each.

## Deploying to Vercel

1. Push this repo to GitHub (the `main` branch).
2. Go to [vercel.com/new](https://vercel.com/new), sign in with GitHub and **Import** the repo.
   Vercel detects Next.js automatically, so leave the build settings as they are.
3. Click **Deploy**. No environment variables are needed. From then on, every push to `main`
   redeploys automatically.

## Project layout

```
app/                  pages and API routes (one folder per page)
components/           UI components (one per file)
lib/types.ts          the app's own data shapes
lib/espn.ts           the ONLY place that talks to ESPN (fetching and caching)
lib/espnMatch.ts      reads ESPN's match lists and scorecards
lib/espnToMatch.ts    turns an ESPN match into the app's match shape
lib/matches.ts        builds the Live, Fixtures, Results and match pages
lib/scope.ts          decides which ESPN matches are shown
lib/priority.ts       the Live page order (Sri Lanka and New Zealand first)
lib/freshness.ts      "fresh if possible, last good copy otherwise"
lib/news.ts           news feeds and filtering
lib/teams.ts          the Test nations and their name variants
lib/competitions.ts   domestic first-class competitions to include
public/icons/         PWA icons
```

Common edits:

- **Priority teams on the Live page**: `PRIORITY_TEAMS` in `lib/priority.ts` (currently Sri Lanka and New Zealand)
- **Add or remove a first-class competition**: `lib/competitions.ts`
- **Add a news feed**: `lib/news.ts` (the `FEEDS` list)
- **How long ESPN copies are kept**: the constants and `revalidate` times in `lib/espn.ts`
- **Errors after a deploy**: if Fixtures or Results ever show an error right after a deploy, it clears within 5 minutes.
- **Fixtures and Results rebuild time**: `revalidate` at the top of `app/fixtures/page.tsx` and `app/results/page.tsx`
