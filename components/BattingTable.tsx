import type { BattingRow } from "@/lib/types";

export default function BattingTable({ rows }: { rows: BattingRow[] }) {
  if (rows.length === 0) return null;
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs uppercase text-neutral-500">
          <th className="py-2 font-semibold">Batter</th>
          <th className="whitespace-nowrap py-2 pl-3 text-right font-semibold">R</th>
          <th className="whitespace-nowrap py-2 pl-3 text-right font-semibold">B</th>
          <th className="whitespace-nowrap py-2 pl-3 text-right font-semibold">4s</th>
          <th className="whitespace-nowrap py-2 pl-3 text-right font-semibold">6s</th>
          <th className="hidden whitespace-nowrap py-2 pl-3 text-right font-semibold min-[400px]:table-cell">SR</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-neutral-200">
        {rows.map((b, i) => {
          const notOut = /not out/i.test(b.dismissal);
          return (
            <tr key={i} className="align-top">
              <td className="py-2 pr-2">
                <div className={`font-semibold ${notOut ? "text-black" : ""}`}>
                  {b.name}
                  {notOut && "*"}
                </div>
                <div className="text-xs text-neutral-500">{b.dismissal}</div>
              </td>
              <td className="whitespace-nowrap py-2 pl-3 text-right text-base font-bold tabular-nums">{b.runs}</td>
              <td className="whitespace-nowrap py-2 pl-3 text-right tabular-nums text-neutral-600">{b.balls}</td>
              <td className="whitespace-nowrap py-2 pl-3 text-right tabular-nums text-neutral-600">{b.fours}</td>
              <td className="whitespace-nowrap py-2 pl-3 text-right tabular-nums text-neutral-600">{b.sixes}</td>
              <td className="hidden whitespace-nowrap py-2 pl-3 text-right tabular-nums text-neutral-600 min-[400px]:table-cell">{b.strikeRate}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
