import Link from "next/link";
import { Radio, Trophy } from "lucide-react";
import { roundLabel } from "@/lib/tournaments/bracket";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { formatMatchDate, formatMatchTime } from "@/lib/utils/match";
import type { Team, TournamentNode } from "@/lib/supabase/types";

/**
 * Read-only single-elimination bracket (football / Agha Cup). Rounds flow left
 * → right into a TROPHY destination — the visual "this is what everyone's
 * playing for". Winners highlight in Fenrix lime, live matches glow, upcoming
 * matches show their kickoff. Horizontal scroll is contained to the canvas.
 */
export function PublicBracketTree({ nodes }: { nodes: TournamentNode[] }) {
  const totalRounds = Math.max(...nodes.map((n) => n.round_number));
  const rounds = Array.from({ length: totalRounds }, (_, i) =>
    nodes.filter((n) => n.round_number === i + 1).sort((a, b) => a.position - b.position)
  );
  const champion = bracketChampion(nodes);

  return (
    <div className="overflow-x-auto pb-2 -mx-4 px-4 sm:mx-0 sm:px-0">
      <div className="flex items-stretch gap-3 sm:gap-5 min-w-fit">
        {rounds.map((roundNodes, i) => (
          <div key={i} className="w-56 sm:w-60 shrink-0 flex flex-col">
            <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-3 text-center">
              {roundLabel(i + 1, totalRounds)}
            </p>
            <div className="flex flex-col justify-around flex-1 gap-3" style={{ minHeight: rounds[0].length * 104 }}>
              {roundNodes.map((node) => (
                <PublicNodeCard key={node.id} node={node} />
              ))}
            </div>
          </div>
        ))}

        {/* Trophy destination */}
        <div className="w-40 sm:w-48 shrink-0 flex flex-col">
          <p className="text-[10px] font-black uppercase tracking-widest text-fenrix-volt mb-3 text-center">Champion</p>
          <div className="flex-1 flex items-center justify-center">
            <ChampionPlaque champion={champion} />
          </div>
        </div>
      </div>
    </div>
  );
}

function ChampionPlaque({ champion }: { champion: Team | null }) {
  return (
    <div
      className={`w-full rounded-3xl border p-5 text-center ${
        champion ? "border-fenrix-volt/40 bg-fenrix-volt/[0.06]" : "border-white/10 bg-zinc-900/70"
      }`}
    >
      <div
        className={`mx-auto h-16 w-16 rounded-2xl grid place-items-center shadow-lg ${
          champion ? "bg-gradient-to-br from-amber-300 to-amber-500 shadow-amber-500/30" : "bg-white/5"
        }`}
      >
        <Trophy className={`h-8 w-8 ${champion ? "text-white" : "text-zinc-600"}`} />
      </div>
      <p className="mt-3 text-[10px] font-black uppercase tracking-widest text-zinc-500">Winner</p>
      <p className={`mt-1 text-lg font-black leading-tight ${champion ? "text-fenrix-volt" : "text-zinc-600 italic"}`}>
        {champion?.name ?? "TBD"}
      </p>
    </div>
  );
}

/** The tournament winner, when the final has been decided. */
export function bracketChampion(nodes: TournamentNode[]): Team | null {
  const totalRounds = Math.max(...nodes.map((n) => n.round_number));
  const final = nodes.find((n) => n.round_number === totalRounds);
  const match = final?.match;
  if (!final || !match || match.status !== "finished") return null;
  if ((match.home_score ?? 0) > (match.away_score ?? 0)) return final.team_a ?? null;
  if ((match.away_score ?? 0) > (match.home_score ?? 0)) return final.team_b ?? null;
  return null;
}

function PublicNodeCard({ node }: { node: TournamentNode }) {
  const match = node.match ?? null;
  const isLive = match?.status === "live" || match?.status === "halftime";
  const finished = match?.status === "finished";
  const isBye = node.round_number === 1 && !!node.team_a_id !== !!node.team_b_id;

  const winnerId = finished
    ? (match!.home_score ?? 0) > (match!.away_score ?? 0)
      ? match!.home_team_id
      : (match!.away_score ?? 0) > (match!.home_score ?? 0)
        ? match!.away_team_id
        : null
    : null;

  const card = (
    <div
      className={`rounded-2xl border p-3 bg-zinc-900/70 backdrop-blur-xl shadow transition-colors ${
        isLive ? "border-fenrix-volt/50 live-glow" : finished ? "border-white/10" : "border-white/10"
      } ${match ? "hover:border-fenrix-volt/40" : ""}`}
    >
      <SlotRow
        team={node.team_a ?? null}
        seed={node.seed_a}
        score={match && (isLive || finished) ? match.home_score : null}
        isWinner={winnerId !== null && winnerId === node.team_a_id}
        dim={winnerId !== null && winnerId !== node.team_a_id}
        placeholder={isBye ? "BYE" : "Winner TBD"}
      />
      <div className="my-1.5 border-t border-white/5" />
      <SlotRow
        team={node.team_b ?? null}
        seed={node.seed_b}
        score={match && (isLive || finished) ? match.away_score : null}
        isWinner={winnerId !== null && winnerId === node.team_b_id}
        dim={winnerId !== null && winnerId !== node.team_b_id}
        placeholder={isBye ? "BYE" : "Winner TBD"}
      />

      <div className="mt-2 flex items-center justify-between gap-2">
        {match ? (
          <span
            className={`inline-flex items-center gap-1 text-[10px] font-black uppercase ${
              isLive ? "text-fenrix-volt" : finished ? "text-green-500" : "text-zinc-500"
            }`}
          >
            {isLive && <Radio className="h-3 w-3 animate-pulse" />}
            {isLive ? "Live — tap to watch" : finished ? "Full-time" : `${formatMatchDate(match.scheduled_at)} · ${formatMatchTime(match.scheduled_at)}`}
          </span>
        ) : (
          <span className="text-[10px] font-bold uppercase text-zinc-600">
            {isBye ? "Advanced on bye" : "Awaiting qualifiers"}
          </span>
        )}
      </div>
    </div>
  );

  if (!match) return card;
  return (
    <Link href={`/match/${match.id}`} className="block">
      {card}
    </Link>
  );
}

function Crest({ team }: { team: Team | null }) {
  if (team?.logo_url) {
    return (
      <div className="relative h-5 w-5 shrink-0 rounded overflow-hidden bg-white/5">
        <RemoteImage src={team.logo_url} alt="" className="object-contain" sizes="20px" />
      </div>
    );
  }
  return (
    <span className="h-5 w-5 shrink-0 rounded" style={{ background: team?.primary_color ?? "#3f3f46" }} />
  );
}

function SlotRow({
  team,
  seed,
  score,
  isWinner,
  dim,
  placeholder,
}: {
  team: Team | null;
  seed: number | null;
  score: number | null;
  isWinner: boolean;
  dim: boolean;
  placeholder: string;
}) {
  return (
    <div className={`flex items-center gap-2 ${dim ? "opacity-45" : ""}`}>
      <span className="w-5 shrink-0 text-[10px] font-black text-zinc-500 tabular-nums">{seed ? `#${seed}` : ""}</span>
      {team ? <Crest team={team} /> : <span className="h-5 w-5 shrink-0" />}
      <span
        className={`flex-1 truncate text-sm ${
          team ? (isWinner ? "font-black text-fenrix-volt" : "font-bold text-white") : "font-semibold text-zinc-600 italic"
        }`}
      >
        {team?.name ?? placeholder}
      </span>
      {score !== null && (
        <span className={`shrink-0 text-sm font-black tabular-nums ${isWinner ? "text-fenrix-volt" : "text-zinc-500"}`}>{score}</span>
      )}
    </div>
  );
}
