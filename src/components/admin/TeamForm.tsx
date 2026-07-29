"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { uploadImage } from "@/lib/storage/uploadImage";
import { saveTeam, deleteTeam, archiveTeam, unarchiveTeam, resetTeam } from "@/app/admin/teams/actions";
import { SportIcon } from "@/components/ui/SportIcon";
import type { Season, Team } from "@/lib/supabase/types";

type Props = {
  team?: Team;
  /** Active leagues the team can be enrolled in. */
  seasons?: Season[];
  /** Season ids the team is already enrolled in (edit mode). */
  assignedSeasonIds?: string[];
};

export function TeamForm({ team, seasons = [], assignedSeasonIds = [] }: Props) {
  const router = useRouter();
  const isEdit = !!team;

  const [form, setForm] = useState({
    name: team?.name ?? "",
    short_name: team?.short_name ?? "",
    slug: team?.slug ?? "",
    logo_url: team?.logo_url ?? "",
    primary_color: team?.primary_color ?? "#1e3a5f",
    secondary_color: team?.secondary_color ?? "#ffffff",
  });
  const [selectedSeasons, setSelectedSeasons] = useState<Set<string>>(new Set(assignedSeasonIds));
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetResult, setResetResult] = useState("");

  function set(field: string, value: string) {
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      if (field === "name" && !isEdit) {
        next.slug = value.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
        if (!next.short_name) next.short_name = value.split(" ").slice(-1)[0].slice(0, 8);
      }
      return next;
    });
  }

  function toggleSeason(id: string) {
    setSelectedSeasons((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");

    try {
      const logoUrl = logoFile ? await uploadImage(logoFile, "team-logos") : form.logo_url || null;
      const result = await saveTeam(
        { ...form, logo_url: logoUrl },
        [...selectedSeasons],
        team?.id
      );

      if (!result.ok) {
        setError(result.error);
        setSaving(false);
        return;
      }
      router.push("/admin/teams");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save team.");
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!team || !confirm(`Delete ${team.name}? This cannot be undone.`)) return;
    setDeleting(true);
    setError("");
    const result = await deleteTeam(team.id);
    if (!result.ok) {
      setError(result.error);
      setDeleting(false);
      return;
    }
    router.push("/admin/teams");
    router.refresh();
  }

  async function handleReset() {
    if (!team) return;
    const typed = prompt(
      `This voids every logged event for ${team.name} across all its matches and cancels its not-yet-started fixtures. This cannot be undone from this screen.\n\nType the team's name to confirm: ${team.name}`
    );
    if (typed !== team.name) return;
    setResetting(true);
    setError("");
    setResetResult("");
    const result = await resetTeam(team.id);
    setResetting(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setResetResult(`Done — voided ${result.eventsVoided} event${result.eventsVoided === 1 ? "" : "s"} and cancelled ${result.fixturesCancelled} fixture${result.fixturesCancelled === 1 ? "" : "s"}.`);
    router.refresh();
  }

  async function handleArchiveToggle() {
    if (!team) return;
    const archiving = team.is_active !== false;
    if (archiving && !confirm(`Archive ${team.name}? It'll drop out of new leagues and matches, but its history stays intact.`)) return;
    setDeleting(true);
    setError("");
    const result = archiving ? await archiveTeam(team.id) : await unarchiveTeam(team.id);
    setDeleting(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 bg-zinc-900/70 backdrop-blur-xl rounded-xl border border-white/10 p-6">
      {team?.is_active === false && (
        <div className="text-xs font-bold uppercase tracking-wide text-amber-400 bg-amber-400/10 border border-amber-400/25 rounded-lg px-3 py-2">
          Archived — hidden from new leagues and matches
        </div>
      )}
      <div>
        <label className="label">Team Name</label>
        <input className="input" value={form.name} onChange={(e) => set("name", e.target.value)} required />
      </div>
      <div>
        <label className="label">Short Name <span className="text-gray-400 font-normal">(shown on scoreboards)</span></label>
        <input className="input" value={form.short_name} onChange={(e) => set("short_name", e.target.value)} maxLength={10} required />
      </div>
      <div>
        <label className="label">Team Logo</label>
        <div className="flex items-center gap-3">
          <div
            className="w-14 h-14 rounded-lg border border-white/10 bg-white/5 flex items-center justify-center overflow-hidden text-xs font-bold text-zinc-500"
            style={!form.logo_url && !logoFile ? { background: form.primary_color } : undefined}
          >
            {logoFile ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={URL.createObjectURL(logoFile)} alt="" className="w-full h-full object-contain" />
            ) : form.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={form.logo_url} alt="" className="w-full h-full object-contain" />
            ) : (
              form.short_name || "Logo"
            )}
          </div>
          <div className="flex-1 space-y-2">
            <input
              type="file"
              accept="image/*"
              className="input"
              onChange={(e) => setLogoFile(e.target.files?.[0] ?? null)}
            />
            <input
              className="input"
              value={form.logo_url}
              onChange={(e) => set("logo_url", e.target.value)}
              placeholder="Or paste an existing logo URL"
            />
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label">Primary Color</label>
          <div className="flex gap-2">
            <input type="color" className="h-9 w-12 rounded border border-gray-200 cursor-pointer" value={form.primary_color} onChange={(e) => set("primary_color", e.target.value)} />
            <input className="input" value={form.primary_color} onChange={(e) => set("primary_color", e.target.value)} pattern="#[0-9a-fA-F]{6}" />
          </div>
        </div>
        <div>
          <label className="label">Secondary Color</label>
          <div className="flex gap-2">
            <input type="color" className="h-9 w-12 rounded border border-gray-200 cursor-pointer" value={form.secondary_color} onChange={(e) => set("secondary_color", e.target.value)} />
            <input className="input" value={form.secondary_color} onChange={(e) => set("secondary_color", e.target.value)} pattern="#[0-9a-fA-F]{6}" />
          </div>
        </div>
      </div>

      <div>
        <label className="label">Leagues</label>
        {seasons.length === 0 ? (
          <p className="text-xs text-zinc-500">No active leagues yet — create one under Seasons, then enrol this team.</p>
        ) : (
          <div className="space-y-2">
            {seasons.map((s) => (
              <label
                key={s.id}
                className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                  selectedSeasons.has(s.id)
                    ? "border-fenrix-volt/50 bg-fenrix-volt/10"
                    : "border-white/10 bg-white/5 hover:bg-white/10"
                }`}
              >
                <input
                  type="checkbox"
                  className="w-4 h-4 rounded"
                  checked={selectedSeasons.has(s.id)}
                  onChange={() => toggleSeason(s.id)}
                />
                <SportIcon slug={s.sport?.slug} className="h-4 w-4 text-fenrix-volt shrink-0" />
                <span className="text-sm font-semibold text-zinc-200">{s.name}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>
      )}
      {resetResult && (
        <div className="text-sm text-fenrix-volt bg-fenrix-volt/10 rounded-lg px-3 py-2">{resetResult}</div>
      )}

      <div className="flex gap-3 pt-2">
        <button type="submit" disabled={saving || deleting} className="btn-primary disabled:opacity-50">
          {saving ? "Saving…" : isEdit ? "Save Changes" : "Create Team"}
        </button>
        <button type="button" onClick={() => router.back()} className="btn-ghost">
          Cancel
        </button>
        {isEdit && (
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              onClick={handleReset}
              disabled={saving || deleting || resetting}
              title="Void every logged event for this team and cancel its scheduled fixtures"
              className="btn-ghost disabled:opacity-50 text-amber-500"
            >
              {resetting ? "Resetting…" : "Reset Team"}
            </button>
            <button type="button" onClick={handleArchiveToggle} disabled={saving || deleting} className="btn-ghost disabled:opacity-50">
              {deleting ? "Working…" : team.is_active === false ? "Unarchive" : "Archive"}
            </button>
            <button type="button" onClick={handleDelete} disabled={saving || deleting} className="btn-danger disabled:opacity-50">
              {deleting ? "Deleting…" : "Delete"}
            </button>
          </div>
        )}
      </div>
    </form>
  );
}
