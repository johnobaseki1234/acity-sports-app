"use client";
import { fixtureInstant } from "@/lib/utils/fixtureTime";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Trophy, Shuffle, Loader2, ListOrdered, Swords, Medal } from "lucide-react";
import { generateAghaCup, setupSuperCup } from "@/app/admin/competitions/actions";
import { LeagueFixturesCard } from "@/components/admin/LeagueFixturesCard";

export type StageTeam = { id: string; name: string; short_name: string };

type Props = {
  leagueSeasonId: string;
  leagueName: string;
  teamCount: number;
  qualified: StageTeam[]; // top 4 (by current standings)
  eliminated: StageTeam[]; // 5th–6th
  /** Set only when the cup ranks teams from a DIFFERENT season than this one
   *  (a new term's Agha Cup still owed against last term's table). */
  standingsSourceName: string | null;
  /** Whether this league's Agha Cup / Super Cup stage has been drawn yet
   *  (phase-bt: both now live inside this same season, tagged by stage). */
  cupDrawn: boolean;
  cupChampionName: string | null;
  superDrawn: boolean;
  superParticipants: { a: string; b: string } | null;
  superChampionName: string | null;
};

export function FootballCompetitionPanel(props: Props) {
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <ListOrdered className="h-5 w-5 text-fenrix-volt" />
        <h2 className="text-lg font-black tracking-tight text-zinc-900 dark:text-white">
          Competition lifecycle
        </h2>
      </div>

      <RegularSeasonStage leagueSeasonId={props.leagueSeasonId} teamCount={props.teamCount} />
      <AghaCupStage {...props} />
      <SuperCupStage {...props} />
    </div>
  );
}

function StageCard({ step, title, children }: { step: number; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white/80 dark:bg-zinc-900/80 p-5 shadow-sm">
      <div className="flex items-center gap-2 mb-3">
        <span className="grid place-items-center h-6 w-6 rounded-lg bg-fenrix-volt/15 text-fenrix-volt text-xs font-black">
          {step}
        </span>
        <h3 className="text-sm font-black uppercase tracking-wider text-zinc-500 dark:text-zinc-400">{title}</h3>
      </div>
      {children}
    </div>
  );
}

function RegularSeasonStage({ leagueSeasonId, teamCount }: { leagueSeasonId: string; teamCount: number }) {
  return (
    <StageCard step={1} title="League · double round-robin">
      <LeagueFixturesCard seasonId={leagueSeasonId} teamCount={teamCount} />
    </StageCard>
  );
}

function AghaCupStage(props: Props) {
  const router = useRouter();
  const [when, setWhen] = useState("");
  const [venue, setVenue] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  return (
    <StageCard step={2} title="Agha Cup · single-elimination knockout">
      {props.standingsSourceName && (
        <p className="mb-3 rounded-lg bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-xs font-semibold text-amber-500">
          Qualification uses <b>{props.standingsSourceName}</b>&apos;s final standings, not this season&apos;s — set on the season&apos;s edit form.
        </p>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
        <div>
          <p className="text-[10px] font-black uppercase tracking-wider text-fenrix-volt mb-1.5">Qualified · Top 4</p>
          <div className="space-y-1">
            {props.qualified.length === 0 ? (
              <p className="text-xs text-zinc-500">No standings yet.</p>
            ) : (
              props.qualified.map((t, i) => (
                <div key={t.id} className="flex items-center gap-2 text-sm">
                  <span className="text-[10px] font-black text-fenrix-volt w-4">{i + 1}</span>
                  <span className="font-bold text-zinc-900 dark:text-white">{t.name}</span>
                </div>
              ))
            )}
          </div>
        </div>
        <div>
          <p className="text-[10px] font-black uppercase tracking-wider text-zinc-500 mb-1.5">Not qualified · 5–6</p>
          <div className="space-y-1">
            {props.eliminated.map((t, i) => (
              <div key={t.id} className="flex items-center gap-2 text-sm">
                <span className="text-[10px] font-black text-zinc-500 w-4">{i + 5}</span>
                <span className="font-semibold text-zinc-500">{t.name}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {props.cupDrawn ? (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-fenrix-volt/[0.06] border border-fenrix-volt/20 px-3 py-2.5">
          <span className="text-sm font-bold text-zinc-900 dark:text-white inline-flex items-center gap-2">
            <Trophy className="h-4 w-4 text-fenrix-volt" />
            {props.cupChampionName ? `Champion: ${props.cupChampionName}` : "Agha Cup bracket drawn"}
          </span>
          <Link href={`/admin/tournaments/${props.leagueSeasonId}?stage=cup`} className="text-xs font-black text-fenrix-volt hover:underline">
            Manage bracket →
          </Link>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="label">Semifinals date &amp; time · Ghana (GMT)</label>
            <input type="datetime-local" className="input" value={when} onChange={(e) => setWhen(e.target.value)} />
          </div>
          <div>
            <label className="label">Venue</label>
            <input className="input" placeholder="e.g. Main Pitch" value={venue} onChange={(e) => setVenue(e.target.value)} />
          </div>
          <button
            disabled={busy || !when || props.qualified.length < 4}
            onClick={async () => {
              setErr(null);
              setBusy(true);
                const res = await generateAghaCup({ leagueSeasonId: props.leagueSeasonId, round1At: fixtureInstant(when), venue });
              setBusy(false);
              if (!res.ok) return setErr(res.error);
              router.refresh();
            }}
            className="btn-primary gap-2 disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shuffle className="h-4 w-4" />}
            Draw Agha Cup (randomised)
          </button>
        </div>
      )}
      {err && <p className="mt-2 text-xs font-semibold text-fenrix-crimson">{err}</p>}
    </StageCard>
  );
}

function SuperCupStage(props: Props) {
  const router = useRouter();
  const [when, setWhen] = useState("");
  const [venue, setVenue] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  return (
    <StageCard step={3} title="Super Cup · single match">
      <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-3 inline-flex items-center gap-1.5">
        <Medal className="h-3.5 w-3.5 text-fenrix-volt" /> League champion vs Agha Cup champion (runner-up if same team).
      </p>

      {props.superParticipants ? (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-fenrix-volt/[0.06] border border-fenrix-volt/20 px-3 py-2.5">
          <span className="text-sm font-bold text-zinc-900 dark:text-white inline-flex items-center gap-2">
            <Swords className="h-4 w-4 text-fenrix-volt" />
            {props.superChampionName
              ? `Champion: ${props.superChampionName}`
              : `${props.superParticipants.a} vs ${props.superParticipants.b}`}
          </span>
          <Link href={`/tournaments/${props.leagueSeasonId}?stage=super_cup`} className="text-xs font-black text-fenrix-volt hover:underline">
            View →
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {props.superDrawn && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-white/5 border border-white/10 px-3 py-2">
              <span className="text-xs text-zinc-500">Empty Super Cup bracket is live — it fills once the cup is played.</span>
              <Link href={`/tournaments/${props.leagueSeasonId}?stage=super_cup`} className="text-xs font-black text-fenrix-volt hover:underline">
                View empty bracket →
              </Link>
            </div>
          )}
          <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="label">Match date &amp; time · Ghana (GMT)</label>
            <input type="datetime-local" className="input" value={when} onChange={(e) => setWhen(e.target.value)} />
          </div>
          <div>
            <label className="label">Venue</label>
            <input className="input" placeholder="e.g. Main Pitch" value={venue} onChange={(e) => setVenue(e.target.value)} />
          </div>
          <button
            disabled={busy || !when}
            onClick={async () => {
              setErr(null);
              setBusy(true);
                const res = await setupSuperCup({ leagueSeasonId: props.leagueSeasonId, scheduledAt: fixtureInstant(when), venue });
              setBusy(false);
              if (!res.ok) return setErr(res.error);
              router.refresh();
            }}
            className="btn-primary gap-2 disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trophy className="h-4 w-4" />}
            Determine & create Super Cup
          </button>
          </div>
        </div>
      )}
      {err && <p className="mt-2 text-xs font-semibold text-fenrix-crimson">{err}</p>}
    </StageCard>
  );
}
