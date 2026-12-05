// Our own data shapes. The rest of the app only uses these types,
// so the cricket data provider can be swapped in lib/cricket.ts.

export type Format = "Test" | "ODI" | "First-class";

export type MatchState = "live" | "upcoming" | "result";

export type TeamScore = {
  name: string; // e.g. "New Zealand"
  short?: string; // e.g. "NZ"
  score?: string; // e.g. "245/6 (62.3 ov)" or "312 & 120/4"
};

export type Match = {
  id: string;
  format: Format;
  state: MatchState;
  series: string;
  startTime: string; // ISO string (UTC)
  status: string; // e.g. "New Zealand won by 5 wickets"
  teams: [TeamScore, TeamScore];
  label?: string; // e.g. "2nd Test", "Only Test", "1st ODI" (from the match name)
  venue?: string; // e.g. "Basin Reserve, Wellington"
  situation?: string; // worked out from the innings, e.g. "Sri Lanka need 23 runs to win"
  providerType?: string; // the data provider's own match type, for debugging filters
  allInnings?: boolean; // true when scores include every innings, not just the latest
  staleSince?: string; // ISO time the shown live score was fetched, set only when it is too old to call live
};

export type BattingRow = {
  name: string;
  dismissal: string; // "not out", "c Smith b Jones"
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: string;
};

export type BowlingRow = {
  name: string;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: string;
};

export type Innings = {
  title: string; // "New Zealand 1st innings"
  total?: string; // "312/10 (98.2 ov)"
  extras?: string;
  batting: BattingRow[];
  bowling: BowlingRow[];
  fallOfWickets: string[]; // ["1-23 (Latham, 8.1 ov)", ...]
};

export type Scorecard = {
  id: string;
  name: string;
  format?: Format;
  ended: boolean;
  status: string;
  venue?: string;
  startTime?: string;
  toss?: string;
  teams: TeamScore[];
  innings: Innings[];
};

export type NewsItem = {
  title: string;
  link: string;
  source: string;
  published: string; // ISO string
  summary?: string;
  image?: string; // thumbnail photo from the feed, if it has one
  teams: string[]; // Test nations mentioned
};

// Every data function returns this wrapper so the UI can show
// a "demo data" badge or a friendly error.
export type Result<T> = {
  data: T;
  demo: boolean;
  error?: string;
};
