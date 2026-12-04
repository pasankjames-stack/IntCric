// Credit line under a scorecard that came from ESPN, with a link to ESPN's own page
// for the same match.
export default function EspnSourceNote({ link }: { link?: string }) {
  return (
    <p className="mt-3 text-center text-xs text-neutral-500">
      Source: ESPN
      {link && (
        <>
          {" · "}
          <a href={link} target="_blank" rel="noopener noreferrer" className="font-semibold text-neutral-700 underline">
            More on ESPN ↗
          </a>
        </>
      )}
    </p>
  );
}
