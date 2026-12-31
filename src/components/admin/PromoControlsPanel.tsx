"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Timer, Megaphone, Loader2, Save, Radio } from "lucide-react";
import { updateSiteSettings } from "@/app/admin/content/actions";
import { MediaUpload } from "@/components/admin/MediaUpload";
import type { Match, Season, SiteSettings } from "@/lib/supabase/types";

/** Stored UTC ISO → the local wall-time string a datetime-local input wants. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/**
 * Homepage promo controls — the admin pipeline for the countdown banner and
 * the featured-tournament flyer. Lives on the Media & Content page since both
 * are promotional homepage surfaces.
 */
export function PromoControlsPanel({
  settings,
  seasons,
  bannerMatches,
}: {
  settings: SiteSettings;
  seasons: Season[];
  bannerMatches: Match[] | null;
}) {
  const router = useRouter();
  const [countdownOn, setCountdownOn] = useState(settings.is_countdown_active);
  const [targetAt, setTargetAt] = useState(toLocalInput(settings.countdown_target_time));
  const [label, setLabel] = useState(settings.countdown_label);
  const [tournamentId, setTournamentId] = useState(settings.featured_tournament_id ?? "");
  const [flyerImage, setFlyerImage] = useState(settings.flyer_image_url ?? "");
  const [flyerTitle, setFlyerTitle] = useState(settings.flyer_title ?? "");
  const [matchId, setMatchId] = useState(settings.featured_match_id ?? "");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  // After a successful save (or someone else changing the row), router.refresh
  // delivers fresh props — resync so the panel always shows what's REALLY live.
  useEffect(() => {
    setCountdownOn(settings.is_countdown_active);
    setTargetAt(toLocalInput(settings.countdown_target_time));
    setLabel(settings.countdown_label);
    setTournamentId(settings.featured_tournament_id ?? "");
    setFlyerImage(settings.flyer_image_url ?? "");
    setFlyerTitle(settings.flyer_title ?? "");
    setMatchId(settings.featured_match_id ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.updated_at]);

  // Edits (including flipping the toggle OFF) only go live on Save — make
  // that unmissable instead of letting the switch masquerade as instant.
  const dirty =
    countdownOn !== settings.is_countdown_active ||
    targetAt !== toLocalInput(settings.countdown_target_time) ||
    label !== settings.countdown_label ||
    tournamentId !== (settings.featured_tournament_id ?? "") ||
    flyerImage !== (settings.flyer_image_url ?? "") ||
    flyerTitle !== (settings.flyer_title ?? "") ||
    matchId !== (settings.featured_match_id ?? "");

  async function save() {
    setError("");
    setSaved(false);
    setBusy(true);
    try {
      const res = await updateSiteSettings({
        is_countdown_active: countdownOn,
        countdown_target_time: targetAt ? new Date(targetAt).toISOString() : null,
        countdown_label: label,
        featured_tournament_id: tournamentId || null,
        flyer_image_url: flyerImage || null,
        flyer_title: flyerTitle || null,
        featured_match_id: matchId || null,
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      router.refresh();
    } catch (e) {
      // A thrown action (network drop, redeploy mid-session) must never
      // strand the button on a spinner — surface it and stay usable.
      setError(e instanceof Error ? e.message : "Save failed — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-lg space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-black uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Homepage Promo Controls
        </h2>
        {dirty && (
          <span className="text-[10px] font-black uppercase tracking-wide text-amber-500 bg-amber-400/10 border border-amber-400/25 px-2 py-1 rounded-full animate-pulse">
            Unsaved changes — press Save
          </span>
        )}
      </div>

      {/* Countdown */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-white">
            <Timer className="h-4 w-4 text-fenrix-volt" /> Countdown banner
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={countdownOn}
            onClick={() => setCountdownOn((v) => !v)}
            className={`relative h-6 w-11 rounded-full transition-colors ${
              countdownOn ? "bg-fenrix-volt" : "bg-zinc-300 dark:bg-zinc-700"
            }`}
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                countdownOn ? "left-[22px]" : "left-0.5"
              }`}
            />
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label">Counts down to</label>
            <input
              type="datetime-local"
              className="input"
              value={targetAt}
              onChange={(e) => setTargetAt(e.target.value)}
            />
          </div>
          <div>
            <label className="label">Banner label</label>
            <input
              className="input"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. College tournament kickoff in"
            />
          </div>
        </div>
      </div>

      <div className="border-t border-zinc-100 dark:border-white/5" />

      {/* Marquee match banner */}
      <div className="space-y-3">
        <span className="inline-flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-white">
          <Radio className="h-4 w-4 text-fenrix-volt" /> Homepage marquee match
        </span>
        <div>
          <label className="label">Lead with</label>
          <select className="input" disabled={!bannerMatches} value={matchId} onChange={(e) => setMatchId(e.target.value)}>
            {!bannerMatches && matchId && <option value={matchId}>Current selection</option>}
            <option value="">Auto — live match, then next kickoff</option>
            {bannerMatches?.map((m) => (
              <option key={m.id} value={m.id}>
                {m.status === "live" || m.status === "halftime" ? "🔴 " : ""}
                {m.home_team?.short_name ?? "TBD"} vs {m.away_team?.short_name ?? "TBD"} — {m.season?.name ?? ""}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-zinc-400 mt-1">
            {!bannerMatches ? "Reload the full match list before changing the featured match." : bannerMatches.length === 0
              ? "No live or today's matches to pin right now — the banner will use auto-selection."
              : "Overrides which match leads Home when more than one is live or on today's board. Only matches still on today's board are listed — the pin clears itself once the game drops off."}
          </p>
        </div>
      </div>

      <div className="border-t border-zinc-100 dark:border-white/5" />

      {/* Featured flyer */}
      <div className="space-y-3">
        <span className="inline-flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-white">
          <Megaphone className="h-4 w-4 text-fenrix-volt" /> Featured tournament flyer
        </span>
        <div>
          <label className="label">Deep-links to</label>
          <select className="input" value={tournamentId} onChange={(e) => setTournamentId(e.target.value)}>
            <option value="">None — flyer hidden</option>
            {seasons.map((s) => (
              <option key={s.id} value={s.id}>
                {s.sport?.icon} {s.name}
                {s.is_tournament ? " (standalone)" : ""}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-zinc-400 mt-1">
            Tapping the flyer opens that tournament&apos;s public bracket at /tournaments/…
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <MediaUpload
              folder="content"
              currentUrl={flyerImage}
              onUpload={setFlyerImage}
              label="Flyer image (optional — 16:9 works best)"
            />
          </div>
          <div>
            <label className="label">Flyer headline override (optional)</label>
            <input
              className="input"
              value={flyerTitle}
              onChange={(e) => setFlyerTitle(e.target.value)}
              placeholder="Defaults to the tournament name"
            />
          </div>
        </div>
      </div>

      {error && <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}

      <button
        type="button"
        onClick={save}
        disabled={busy}
        className={`btn-primary gap-2 disabled:opacity-50 ${dirty && !busy ? "animate-pulse shadow-lg shadow-fenrix-volt/30" : ""}`}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        {saved ? "Saved!" : dirty ? "Save changes to go live" : "Save promo settings"}
      </button>
    </div>
  );
}
