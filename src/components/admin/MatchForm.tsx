"use client";

import { useState, useMemo, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { fixtureInput, fixtureInstant } from "@/lib/utils/fixtureTime";
import { deleteMatchCompletely } from "@/app/admin/matches/actions";
import type { Match, Season, Sport, Team } from "@/lib/supabase/types";

type MatchType = "league" | "tournament" | "friendly";

const MATCH_TYPE_OPTIONS: { value: MatchType; label: string; hint: string }[] = [
  { value: "league", label: "League Match", hint: "Counts toward standings" },
  { value: "tournament", label: "Tournament Match", hint: "Knockout bracket game" },
  { value: "friendly", label: "Friendly Exhibition", hint: "Full stats, zero standings impact" },
];

export function MatchForm({
  match,
  seasons,
  teams,
  seasonTeams,
  sports,
}: {
  match?: Match;
  seasons: Season[];
  teams: Team[];
  seasonTeams: { season_id: string; team_id: string }[];
  sports: Sport[];
}) {
  const router = useRouter();
  const isEdit = !!match;

  const [matchType, setMatchType] = useState<MatchType>(match?.match_type ?? "league");
  const [form, setForm] = useState({
    season_id: match?.season_id ?? "",
    sport_id: sports[0]?.id ?? "", // friendlies pick a sport instead of a league
    home_team_id: match?.home_team_id ?? "",
    away_team_id: match?.away_team_id ?? "",
    venue: match?.venue ?? "",
    scheduled_at: match?.scheduled_at
      ? fixtureInput(match.scheduled_at)
      : "",
    matchday: String(match?.matchday ?? ""),
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Friendlies never show the league picker; the other types each get their
  // own slice of seasons (real leagues vs standalone tournaments).
  const seasonOptions = useMemo(() => {
    if (matchType === "tournament") return seasons.filter((s) => s.is_tournament && !s.is_friendlies);
    return seasons.filter((s) => !s.is_tournament && !s.is_friendlies);
  }, [seasons, matchType]);

  // Only teams actually rostered in the selected league — prevents scheduling
  // a match between two teams that don't even play the same sport (a real
  // bug that produced nonsense fixtures in prod, e.g. a basketball team vs
  // a football team). Falls back to every team if a league has no roster
  // data yet, so the form never becomes unusable. Friendlies deliberately
  // draw from EVERY active team — exhibition games cross league lines.
  const rosterTeams = useMemo(() => {
    if (matchType === "friendly") return teams;
    if (!form.season_id) return teams;
    const rosterIds = new Set(
      seasonTeams.filter((st) => st.season_id === form.season_id).map((st) => st.team_id)
    );
    if (rosterIds.size === 0) return teams;
    return teams.filter((t) => rosterIds.has(t.id));
  }, [teams, seasonTeams, form.season_id, matchType]);

  function set(field: string, value: string) {
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      // Changing the league can invalidate the previously picked teams —
      // clear them rather than silently keep an out-of-league selection.
      if (field === "season_id") {
        const rosterIds = new Set(
          seasonTeams.filter((st) => st.season_id === value).map((st) => st.team_id)
        );
        if (rosterIds.size > 0) {
          if (!rosterIds.has(prev.home_team_id)) next.home_team_id = "";
          if (!rosterIds.has(prev.away_team_id)) next.away_team_id = "";
        }
      }
      return next;
    });
  }

  function pickType(next: MatchType) {
    setMatchType(next);
    setError("");
    // Season slices differ per type — clear a selection that no longer applies.
    setForm((prev) => ({ ...prev, season_id: "" }));
  }

  /**
   * Friendlies live in a per-sport "Friendlies · {Sport}" container season
   * (season_id is NOT NULL by schema and carries the sport for the scorer
   * console) — resolve it, creating it on first use.
   */
  async function resolveFriendlySeason(supabase: ReturnType<typeof createClient>): Promise<string> {
    const { data: existing, error: findError } = await supabase
      .from("seasons")
      .select("id")
      .eq("is_friendlies", true)
      .eq("sport_id", form.sport_id)
      .maybeSingle();
    if (findError) throw new Error(findError.message);
    if (existing) return existing.id;

    const sport = sports.find((s) => s.id === form.sport_id);
    const today = new Date();
    const farFuture = new Date(today.getFullYear() + 10, 11, 31);
    const { data: created, error: createError } = await supabase
      .from("seasons")
      .insert({
        sport_id: form.sport_id,
        name: `Friendlies · ${sport?.name ?? "Exhibition"}`,
        start_date: today.toISOString().slice(0, 10),
        end_date: farFuture.toISOString().slice(0, 10),
        is_active: true,
        // is_tournament inherits every standings/league-picker exclusion.
        is_tournament: true,
        is_friendlies: true,
        standings_config: { points_win: 0, points_draw: 0, points_loss: 0 },
        playoff_format: "best_of_3",
      })
      .select("id")
      .single();
    if (createError || !created) throw new Error(createError?.message ?? "Could not set up the friendlies container.");
    return created.id;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (form.home_team_id === form.away_team_id) {
      setError("Home and away teams must be different.");
      return;
    }
    if (matchType === "friendly" && !form.sport_id) {
      setError("Pick the sport this friendly is played under.");
      return;
    }
    setSaving(true);
    setError("");
    const supabase = createClient();

    try {
      const seasonId =
        matchType === "friendly" ? await resolveFriendlySeason(supabase) : form.season_id;

      const payload = {
        season_id: seasonId,
        home_team_id: form.home_team_id,
        away_team_id: form.away_team_id,
        venue: form.venue,
        scheduled_at: fixtureInstant(form.scheduled_at, match?.scheduled_at),
        matchday: matchType === "friendly" ? null : form.matchday ? parseInt(form.matchday) : null,
        status: match?.status ?? "scheduled",
        match_type: matchType,
      };

      const { error } = isEdit
        ? await supabase.from("matches").update(payload).eq("id", match.id)
        : await supabase.from("matches").insert(payload);
      if (error) throw new Error(error.message);

      router.push("/admin/matches");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the match.");
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!match) return;
    // A finished/live match carries a real result — make the admin say so
    // explicitly before it's gone from fixtures, standings, and brackets.
    const hasRealResult = ["live", "halftime", "finished"].includes(match.status);
    const prompt = hasRealResult
      ? "This match has a real result recorded. Deleting it permanently removes it from fixtures, standings, and any bracket/series it counted toward. This cannot be undone. Delete anyway?"
      : "Delete this match? This cannot be undone.";
    if (!confirm(prompt)) return;

    setSaving(true);
    const res = await deleteMatchCompletely(match.id);
    setSaving(false);
    if (!res.ok) {
      setError(`Could not delete match: ${res.error}`);
      return;
    }
    router.push("/admin/matches");
    router.refresh();
  }

  async function handleCancel() {
    if (!match || !confirm("Cancel this match? It stays on record marked Cancelled — e.g. for rain — and drops out of standings and live scoring.")) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("matches")
      .update({ status: "cancelled", clock_running: false })
      .eq("id", match.id);
    if (error) {
      setError(`Could not cancel match: ${error.message}`);
      return;
    }
    router.push("/admin/matches");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 bg-zinc-900/70 backdrop-blur-xl rounded-xl border border-white/10 p-6">
      {/* Match type selector */}
      <div>
        <label className="label">Match Type</label>
        <div className="grid grid-cols-3 gap-2">
          {MATCH_TYPE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => pickType(option.value)}
              disabled={isEdit}
              title={option.hint}
              className={`rounded-xl px-2 py-2.5 text-xs font-black transition disabled:opacity-60 ${
                matchType === option.value
                  ? "bg-fenrix-volt text-black shadow-md shadow-fenrix-volt/25"
                  : "bg-white/5 text-zinc-300 border border-white/10 hover:bg-white/10"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-zinc-500 mt-1.5">
          {MATCH_TYPE_OPTIONS.find((o) => o.value === matchType)?.hint}
          {matchType === "tournament" && " — bracket games are usually created from Admin → Brackets."}
        </p>
      </div>

      {matchType === "friendly" ? (
        <div>
          <label className="label">Sport</label>
          <select className="input" value={form.sport_id} onChange={(e) => set("sport_id", e.target.value)} required>
            {sports.map((s) => (
              <option key={s.id} value={s.id}>{s.icon} {s.name}</option>
            ))}
          </select>
        </div>
      ) : (
        <div>
          <label className="label">{matchType === "tournament" ? "Tournament" : "Season / League"}</label>
          <select className="input" value={form.season_id} onChange={(e) => set("season_id", e.target.value)} required>
            <option value="">Select {matchType === "tournament" ? "tournament" : "season"}…</option>
            {seasonOptions.map((s) => (
              <option key={s.id} value={s.id}>{s.sport?.icon} {s.name}</option>
            ))}
          </select>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label">Home Team</label>
          <select className="input" value={form.home_team_id} onChange={(e) => set("home_team_id", e.target.value)} required>
            <option value="">Select…</option>
            {rosterTeams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Away Team</label>
          <select className="input" value={form.away_team_id} onChange={(e) => set("away_team_id", e.target.value)} required>
            <option value="">Select…</option>
            {rosterTeams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="fixture-time">Date &amp; time in Ghana (GMT)</label>
        <input id="fixture-time" type="datetime-local" className="input" value={form.scheduled_at} onChange={(e) => set("scheduled_at", e.target.value)} required />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label">Venue</label>
          <input className="input" value={form.venue} onChange={(e) => set("venue", e.target.value)} placeholder="e.g. Main Pitch" required />
        </div>
        {matchType !== "friendly" && (
          <div>
            <label className="label">Matchday (optional)</label>
            <input type="number" className="input" value={form.matchday} onChange={(e) => set("matchday", e.target.value)} min={1} placeholder="1" />
          </div>
        )}
      </div>

      {error && <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}

      <div className="flex gap-3 pt-2">
        <button type="submit" disabled={saving} className="btn-primary disabled:opacity-50">
          {saving ? "Saving…" : isEdit ? "Save Changes" : matchType === "friendly" ? "Schedule Friendly" : "Schedule Match"}
        </button>
        <button type="button" onClick={() => router.back()} className="btn-ghost">Cancel</button>
        {isEdit && match && ["scheduled", "live", "halftime"].includes(match.status) && (
          <button type="button" onClick={handleCancel} className="btn-ghost ml-auto text-amber-500">
            Cancel Match
          </button>
        )}
        {isEdit && match && (
          <button type="button" onClick={handleDelete} disabled={saving} className="btn-danger disabled:opacity-50">
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
