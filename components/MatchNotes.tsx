// The latest close-of-play line under the scorecard, e.g.
// "Close of play: day 2 - Western Australia 1st innings 228/4 (...)".
export default function MatchNotes({ closeOfPlay }: { closeOfPlay?: string }) {
  if (!closeOfPlay) return null;
  return <p className="mt-3 text-sm text-neutral-600">Close of play: {closeOfPlay}</p>;
}
