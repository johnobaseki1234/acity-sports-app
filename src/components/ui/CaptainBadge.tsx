/** Armband badge for the squad captain / vice-captain (phase-bf).
 *  `matchOnly` marks someone wearing the armband for THIS match only —
 *  e.g. after the captain was substituted off. */
export function CaptainBadge({
  role,
  matchOnly = false,
}: {
  role?: "captain" | "vice_captain" | null;
  matchOnly?: boolean;
}) {
  if (!role && !matchOnly) return null;
  const isCaptain = matchOnly || role === "captain";
  const title = matchOnly ? "Match captain" : isCaptain ? "Captain" : "Vice-Captain";
  return (
    <span
      title={title}
      aria-label={title}
      className={`ml-1.5 inline-flex shrink-0 items-center rounded px-1 text-[9px] font-black leading-4 ${
        isCaptain ? "bg-fenrix-volt text-black" : "bg-white/10 text-zinc-300 border border-white/15"
      }`}
    >
      {isCaptain ? "C" : "VC"}
    </span>
  );
}
