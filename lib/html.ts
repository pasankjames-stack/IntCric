// ESPN text arrives HTML-encoded ("inns &amp; 25 runs", "c &dagger;Carey"). Turn it into plain text.
const NAMED: Record<string, string> = { amp: "&", dagger: "†", nbsp: " ", quot: '"', apos: "'", lt: "<", gt: ">" };

export function decodeText(s: string): string {
  return s
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
      if (code[0] === "#") {
        const n = code[1] === "x" || code[1] === "X" ? Number.parseInt(code.slice(2), 16) : Number.parseInt(code.slice(1), 10);
        return Number.isFinite(n) ? String.fromCodePoint(n) : m;
      }
      return NAMED[code.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, " ")
    .trim();
}
