"use client";
import { fixtureInstant } from "@/lib/utils/fixtureTime";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarPlus, ExternalLink, Loader2, Radio, Trash2 } from "lucide-react";
import { createNodeFixture, deleteBracket } from "@/app/admin/tournaments/actions";
import { roundLabel } from "@/lib/tournaments/bracket";
import type { TournamentNode } from "@/lib/supabase/types";

type Props = { seasonId: string; nodes: TournamentNode[] };

export function BracketTree({ seasonId, nodes }: Props) {
  const router = useRouter();
  const [busyDelete, setBusyDelete] = useState(false);
  const totalRounds = Math.max(...nodes.map((n) => n.round_number));
  const rounds = Array.from({ length: totalRounds }, (_, i) =>
    nodes.filter((n) => n.round_number === i + 1).sort((a, b) => a.position - b.position)
  );

  async function removeBracket() {
    if (!confirm("Delete this bracket and its unplayed fixtures? This cannot be undone.")) return;
    setBusyDelete(true);
    const res = await deleteBracket(seasonId);
    setBusyDelete(false);
    if (!res.ok) {
      alert(res.error);
      return;
    }
    router.push("/admin/tournaments");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button
          onClick={removeBracket}
          disabled={busyDelete}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-fenrix-crimson hover:bg-fenrix-crimson/10 rounded-lg px-3 py-1.5 transition disabled:opacity-40"
        >
          {busyDelete ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
          Delete bracket
        </button>
      </div>

      {/* One column per round; later rounds get taller gaps so nodes sit
          between their two feeders — the classic printed-bracket shape. */}
      <div className="overflow-x-auto pb-2">
        <div className="flex gap-4 min-w-fit">
          {rounds.map((roundNodes, i) => (
            <div key={i} className="w-60 shrink-0">
              <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-3 text-center">
                {roundLabel(i + 1, totalRounds)}
              </p>
              <div className="flex flex-col justify-around h-full gap-3" style={{ minHeight: rounds[0].length * 108 }}>
                {roundNodes.map((node) => (
                  <NodeCard key={node.id} node={node} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function NodeCard({ node }: { node: TournamentNode }) {
  const match = node.match ?? null;
  const isLive = match?.status === "live" || match?.status === "halftime";
  const finished = match?.status === "finished";
  const ready = !!node.team_a_id && !!node.team_b_id;
  const isBye = node.round_number === 1 && !!node.team_a_id !== !!node.team_b_id;

  const winnerId = finished
    ? (match!.home_score ?? 0) > (match!.away_score ?? 0)
      ? match!.home_team_id
      : (match!.away_score ?? 0) > (match!.home_score ?? 0)
        ? match!.away_team_id
        : null
    : null;

  return (
    <div
      className={`rounded-2xl border p-3 bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl shadow ${
        isLive ? "border-fenrix-volt/50" : "border-zinc-200 dark:border-zinc-800"
      }`}
    >
      <SlotRow
        name={node.team_a?.name ?? null}
        seed={node.seed_a}
        score={match && (isLive || finished) ? match.home_score : null}
        isWinner={winnerId !== null && winnerId === node.team_a_id}
        placeholder={isBye ? "BYE" : "Winner TBD"}
      />
      <div className="my-1.5 border-t border-zinc-100 dark:border-white/5" />
      <SlotRow
        name={node.team_b?.name ?? null}
        seed={node.seed_b}
        score={match && (isLive || finished) ? match.away_score : null}
        isWinner={winnerId !== null && winnerId === node.team_b_id}
        placeholder={isBye ? "BYE" : "Winner TBD"}
      />

      <div className="mt-2.5 flex items-center justify-between gap-2">
        {match ? (
          <>
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-black uppercase ${
                isLive ? "text-fenrix-volt" : finished ? "text-green-500" : "text-zinc-400"
              }`}
            >
              {isLive && <Radio className="h-3 w-3 animate-pulse" />}
              {isLive ? "Live" : finished ? "Full-time" : new Date(match.scheduled_at).toLocaleString("en-GH", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
            </span>
            <Link
              href={`/admin/matches/${match.id}`}
              className="inline-flex items-center gap-1 text-[10px] font-bold text-fenrix-volt hover:underline"
            >
              Manage <ExternalLink className="h-3 w-3" />
            </Link>
          </>
        ) : ready ? (
          <ScheduleInline nodeId={node.id} />
        ) : (
          <span className="text-[10px] font-bold uppercase text-zinc-500">
            {isBye ? "Advanced on bye" : "Awaiting qualifiers"}
          </span>
        )}
      </div>
    </div>
  );
}

function SlotRow({
  name,
  seed,
  score,
  isWinner,
  placeholder,
}: {
  name: string | null;
  seed: number | null;
  score: number | null;
  isWinner: boolean;
  placeholder: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-6 shrink-0 text-[10px] font-black text-zinc-400 tabular-nums">
        {seed ? `#${seed}` : ""}
      </span>
      <span
        className={`flex-1 truncate text-sm ${
          name
            ? isWinner
              ? "font-black text-fenrix-volt"
              : "font-bold text-zinc-900 dark:text-white"
            : "font-semibold text-zinc-400 dark:text-zinc-600 italic"
        }`}
      >
        {name ?? placeholder}
      </span>
      {score !== null && (
        <span className={`shrink-0 text-sm font-black tabular-nums ${isWinner ? "text-fenrix-volt" : "text-zinc-500"}`}>
          {score}
        </span>
      )}
    </div>
  );
}

/** Both qualifiers known, no fixture yet — schedule it right on the card. */
function ScheduleInline({ nodeId }: { nodeId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState("");
  const [venue, setVenue] = useState("");
  const [busy, setBusy] = useState(false);

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 text-[10px] font-black uppercase text-fenrix-volt hover:underline"
      >
        <CalendarPlus className="h-3 w-3" /> Schedule fixture
      </button>
    );
  }

  return (
    <div className="w-full space-y-1.5">
      <p className="text-xs text-zinc-400">Ghana time (GMT)</p>
      <input
        type="datetime-local"
        className="input !py-1 !text-xs"
        value={when}
        onChange={(e) => setWhen(e.target.value)}
      />
      <input
        className="input !py-1 !text-xs"
        placeholder="Venue"
        value={venue}
        onChange={(e) => setVenue(e.target.value)}
      />
      <div className="flex gap-1.5">
        <button
          disabled={busy || !when}
          onClick={async () => {
            setBusy(true);
            const res = await createNodeFixture({ nodeId, scheduledAt: fixtureInstant(when), venue });
            setBusy(false);
            if (!res.ok) {
              alert(res.error);
              return;
            }
            router.refresh();
          }}
          className="flex-1 rounded-lg bg-fenrix-volt text-black text-[10px] font-black uppercase py-1.5 disabled:opacity-40"
        >
          {busy ? "Creating…" : "Create"}
        </button>
        <button
          onClick={() => setOpen(false)}
          className="rounded-lg bg-black/5 dark:bg-white/5 text-[10px] font-bold uppercase px-2.5 text-zinc-500"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
