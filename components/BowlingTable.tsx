import type { BowlingRow } from "@/lib/types";

export default function BowlingTable({ rows }: { rows: BowlingRow[] }) {
  if (rows.length === 0) return null;
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs uppercase text-neutral-500">
          <th className="py-2 font-semibold">Bowler</th>
          <th className="py-2 text-right font-semibold">O</th>
          <th className="py-2 text-right font-semibold">M</th>
          <th className="py-2 text-right font-semibold">R</th>
          <th className="py-2 text-right font-semibold">W</th>
          <th className="hidden py-2 text-right font-semibold min-[400px]:table-cell">Econ</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-neutral-800">
        {rows.map((b, i) => (
          <tr key={i}>
            <td className="py-2 pr-2 font-semibold">{b.name}</td>
            <td className="py-2 text-right tabular-nums text-neutral-400">{b.overs}</td>
            <td className="py-2 text-right tabular-nums text-neutral-400">{b.maidens}</td>
            <td className="py-2 text-right tabular-nums text-neutral-400">{b.runs}</td>
            <td className="py-2 text-right text-base font-bold tabular-nums">{b.wickets}</td>
            <td className="hidden py-2 text-right tabular-nums text-neutral-400 min-[400px]:table-cell">{b.economy}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
