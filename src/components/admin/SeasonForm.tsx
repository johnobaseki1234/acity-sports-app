"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { School, Season, Sport } from "@/lib/supabase/types";

export function SeasonForm({
  season,
  sports,
  schools = [],
  priorSeasons = [],
}: {
  season?: Season;
  sports: Sport[];
  schools?: School[];
  /** Other seasons of the same sport a cup stage could borrow standings from
   *  (phase-bt) — e.g. last term's league, for a new term's Agha Cup that's
   *  still owed against it. */
  priorSeasons?: Season[];
}) {
  const router = useRouter();
  const isEdit = !!season;

  const [form, setForm] = useState({
    school_id: season?.school_id ?? schools[0]?.id ?? "",
    sport_id: season?.sport_id ?? sports[0]?.id ?? "",
    name: season?.name ?? "",
    start_date: season?.start_date ?? "",
    end_date: season?.end_date ?? "",
    is_active: season?.is_active ?? false,
    squad_size: season?.squad_size != null ? String(season.squad_size) : "11",
    playoff_format: season?.playoff_format ?? "best_of_3",
    regular_season_matchweeks: season?.regular_season_matchweeks != null ? String(season.regular_season_matchweeks) : "",
    standings_source_season_id: season?.standings_source_season_id ?? "",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function set(field: string, value: string | boolean) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  function standingsConfigForSport(sportId: string) {
    const sport = sports.find((s) => s.id === sportId);
    if (sport?.slug === "basketball") {
      return { points_win: 2, points_draw: 0, points_loss: 0 };
    }
    return { points_win: 3, points_draw: 1, points_loss: 0 };
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    const supabase = createClient();

    const isFootball = sports.find((s) => s.id === form.sport_id)?.slug === "football";
    const payload = {
      ...form,
      school_id: form.school_id || null,
      // Squad size only applies to football (9/10/11-aside); other sports use their defaults.
      squad_size: isFootball ? parseInt(form.squad_size) : null,
      regular_season_matchweeks: form.regular_season_matchweeks ? parseInt(form.regular_season_matchweeks) : null,
      // Preserve whatever cup stages this season already declared — only the
      // points/draw/loss values come from the sport default.
      standings_config: { ...standingsConfigForSport(form.sport_id), stages: season?.standings_config?.stages },
      standings_source_season_id: form.standings_source_season_id || null,
    };

    const { error } = isEdit
      ? await supabase.from("seasons").update(payload).eq("id", season.id)
      : await supabase.from("seasons").insert(payload);

    if (error) { setError(error.message); setSaving(false); return; }
    router.push("/admin/seasons");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 bg-zinc-900/70 backdrop-blur-xl rounded-xl border border-white/10 p-6">
      {schools.length > 0 && (
        <div>
          <label className="label">School</label>
          <select className="input" value={form.school_id} onChange={(e) => set("school_id", e.target.value)} required>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
      )}
      <div>
        <label className="label">Sport</label>
        <select className="input" value={form.sport_id} onChange={(e) => set("sport_id", e.target.value)} required>
          {sports.map((s) => (
            <option key={s.id} value={s.id}>{s.icon} {s.name}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="label">Season Name</label>
        <input className="input" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Inter-Hall Football 2026" required />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label">Start Date</label>
          <input type="date" className="input" value={form.start_date} onChange={(e) => set("start_date", e.target.value)} required />
        </div>
        <div>
          <label className="label">End Date</label>
          <input type="date" className="input" value={form.end_date} onChange={(e) => set("end_date", e.target.value)} required />
        </div>
      </div>
      <div>
        <label className="label">League Matchweeks (optional)</label>
        <input
          type="number"
          min="1"
          className="input"
          value={form.regular_season_matchweeks}
          onChange={(e) => set("regular_season_matchweeks", e.target.value)}
          placeholder="e.g. 10"
        />
        <p className="text-[11px] text-gray-400 mt-1.5">How many matchdays the league runs before playoffs. Leave blank if not fixed yet.</p>
      </div>
      {priorSeasons.filter((s) => s.sport_id === form.sport_id && s.id !== season?.id).length > 0 && (
        <div>
          <label className="label">Draw cup stages (Agha Cup, Super Cup, etc.) from</label>
          <select
            className="input"
            value={form.standings_source_season_id}
            onChange={(e) => set("standings_source_season_id", e.target.value)}
          >
            <option value="">This season&apos;s own standings</option>
            {priorSeasons
              .filter((s) => s.sport_id === form.sport_id && s.id !== season?.id)
              .map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
          </select>
          <p className="text-[11px] text-gray-400 mt-1.5">
            Only set this when a cup is still owed against a PRIOR season&apos;s final table — e.g. last term&apos;s Agha
            Cup, being played now under this new season. Leave as &quot;own standings&quot; otherwise.
          </p>
        </div>
      )}
      {sports.find((s) => s.id === form.sport_id)?.slug === "football" && (
        <div>
          <label className="label">Team Size (a-side)</label>
          <div className="grid grid-cols-3 gap-2">
            {["9", "10", "11"].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => set("squad_size", n)}
                className={`h-11 rounded-xl text-sm font-bold transition ${
                  form.squad_size === n
                    ? "bg-fenrix-volt text-black shadow-md shadow-fenrix-volt/25"
                    : "bg-black/5 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700"
                }`}
              >
                {n}-aside
              </button>
            ))}
          </div>
          <p className="text-[11px] text-gray-400 mt-1.5">Sets the tactical lineup format for every match in this league.</p>
        </div>
      )}

      <div>
        <label className="label">Playoff Series Format</label>
        <div className="grid grid-cols-3 gap-2">
          {(["best_of_3", "best_of_5", "best_of_7"] as const).map((format) => (
            <button
              key={format}
              type="button"
              onClick={() => set("playoff_format", format)}
              className={`h-11 rounded-xl text-sm font-bold transition ${
                form.playoff_format === format
                  ? "bg-fenrix-volt text-black shadow-md shadow-fenrix-volt/25"
                  : "bg-black/5 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700"
              }`}
            >
              Best of {format.split("_")[2]}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-gray-400 mt-1.5">How many games a post-season series runs for this league.</p>
      </div>

      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={form.is_active} onChange={(e) => set("is_active", e.target.checked)} className="w-4 h-4 rounded" />
        <span className="text-sm font-medium text-zinc-300">Mark as active season</span>
      </label>

      {error && <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}

      <div className="flex gap-3 pt-2">
        <button type="submit" disabled={saving} className="btn-primary disabled:opacity-50">
          {saving ? "Saving…" : isEdit ? "Save Changes" : "Create Season"}
        </button>
        <button type="button" onClick={() => router.back()} className="btn-ghost">Cancel</button>
      </div>
    </form>
  );
}
