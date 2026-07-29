"use client";

import { useState, useRef, useEffect, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { uploadImage } from "@/lib/storage/uploadImage";
import type { Sport, School } from "@/lib/supabase/types";
import { addSchool, updateSchool } from "@/app/admin/network/actions";

/** Provisions a new School, or edits an existing one — logo included either way. */
export function SchoolForm({ school }: { school?: School }) {
  const router = useRouter();
  const isEdit = !!school;
  const formRef = useRef<HTMLFormElement>(null);

  const [name, setName] = useState(school?.name ?? "");
  const [shortName, setShortName] = useState(school?.short_name ?? "");
  const [primaryColor, setPrimaryColor] = useState(school?.primary_color ?? "#CCFF00");
  const [logoUrl, setLogoUrl] = useState(school?.logo_url ?? "");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const resolvedLogoUrl = logoFile ? await uploadImage(logoFile, "school-logos") : logoUrl;

      const formData = new FormData();
      formData.set("name", name);
      formData.set("shortName", shortName);
      formData.set("primaryColor", primaryColor);
      formData.set("logoUrl", resolvedLogoUrl || "");

      const result = isEdit ? await updateSchool(school.id, formData) : await addSchool(formData);

      if (result.error) {
        setError(result.error);
        setSaving(false);
        return;
      }

      if (isEdit) {
        router.push("/admin/network");
        router.refresh();
      } else {
        setSuccess("School added successfully.");
        setName("");
        setShortName("");
        setPrimaryColor("#CCFF00");
        setLogoUrl("");
        setLogoFile(null);
        formRef.current?.reset();
        setSaving(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save school.");
      setSaving(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4 bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl rounded-2xl border border-zinc-200 dark:border-zinc-800 p-6">
      <h3 className="font-bold text-zinc-900 dark:text-white">{isEdit ? "Edit School" : "New School / University"}</h3>
      <div>
        <label className="label">School Name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} className="input" placeholder="e.g. Ashesi University" required />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label">Short Code</label>
          <input value={shortName} onChange={(e) => setShortName(e.target.value)} className="input" placeholder="e.g. ASH" maxLength={4} style={{ textTransform: "uppercase" }} />
        </div>
        <div>
          <label className="label">Brand Color</label>
          <input type="color" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="input h-11 p-1" />
        </div>
      </div>
      <div>
        <label className="label">School Logo</label>
        <div className="flex items-center gap-3">
          <div
            className="w-14 h-14 rounded-lg border border-zinc-200 dark:border-white/10 bg-white/5 flex items-center justify-center overflow-hidden text-xs font-bold text-zinc-500"
            style={!logoUrl && !logoFile ? { background: primaryColor } : undefined}
          >
            {logoFile ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={URL.createObjectURL(logoFile)} alt="" className="w-full h-full object-contain" />
            ) : logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoUrl} alt="" className="w-full h-full object-contain" />
            ) : (
              shortName || "Logo"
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
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
              placeholder="Or paste an existing logo URL"
            />
          </div>
        </div>
      </div>
      {error && <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}
      {success && <div className="text-sm text-green-700 dark:text-green-400 bg-green-100 dark:bg-green-500/10 rounded-lg px-3 py-2">{success}</div>}
      <div className="flex gap-3">
        <button type="submit" disabled={saving} className="btn-primary disabled:opacity-50">
          {saving ? "Saving…" : isEdit ? "Save Changes" : "Add School"}
        </button>
        {isEdit && (
          <button type="button" onClick={() => router.back()} className="btn-ghost">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

/** Provisions a new League (an active Season row under a school + sport). */
export function NewLeagueForm({ schools, sports }: { schools: School[]; sports: Sport[] }) {
  const router = useRouter();
  const [schoolId, setSchoolId] = useState(schools[0]?.id ?? "");
  const [sportId, setSportId] = useState(sports[0]?.id ?? "");
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Sync the selected ids once the option lists are available. Guards against
  // the controlled-<select> initializing to "" when the page first rendered
  // with an empty list (e.g. before the first school was added) — otherwise the
  // dropdown shows the first option but submits an empty-string UUID.
  useEffect(() => {
    if (!schoolId && schools[0]) setSchoolId(schools[0].id);
  }, [schools, schoolId]);
  useEffect(() => {
    if (!sportId && sports[0]) setSportId(sports[0].id);
  }, [sports, sportId]);

  function standingsConfigForSport(id: string) {
    const sport = sports.find((s) => s.id === id);
    if (sport?.slug === "basketball") return { points_win: 2, points_draw: 0, points_loss: 0 };
    return { points_win: 3, points_draw: 1, points_loss: 0 };
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");

    // Resolve effective ids defensively in case state is still empty.
    const effectiveSchoolId = schoolId || schools[0]?.id || "";
    const effectiveSportId = sportId || sports[0]?.id || "";
    if (!effectiveSchoolId || !effectiveSportId) {
      setError("Please select a school and a sport.");
      setSaving(false);
      return;
    }

    const supabase = createClient();

    const { error } = await supabase.from("seasons").insert({
      school_id: effectiveSchoolId,
      sport_id: effectiveSportId,
      name,
      start_date: startDate,
      end_date: endDate,
      is_active: isActive,
      standings_config: standingsConfigForSport(effectiveSportId),
    });

    if (error) { setError(error.message); setSaving(false); return; }
    setName("");
    setStartDate("");
    setEndDate("");
    router.refresh();
    setSaving(false);
  }

  if (schools.length === 0) {
    return (
      <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl rounded-2xl border border-zinc-200 dark:border-zinc-800 p-6 text-sm text-zinc-500">
        Add a school first before provisioning a league under it.
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl rounded-2xl border border-zinc-200 dark:border-zinc-800 p-6">
      <h3 className="font-bold text-zinc-900 dark:text-white">New League / Season</h3>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label">School</label>
          <select className="input" value={schoolId} onChange={(e) => setSchoolId(e.target.value)} required>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Sport</label>
          <select className="input" value={sportId} onChange={(e) => setSportId(e.target.value)} required>
            {sports.map((s) => (
              <option key={s.id} value={s.id}>{s.icon} {s.name}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className="label">League Name</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. AFL Season 1" required />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label">Start Date</label>
          <input type="date" className="input" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
        </div>
        <div>
          <label className="label">End Date</label>
          <input type="date" className="input" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
        </div>
      </div>
      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="w-4 h-4 rounded" />
        <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Mark as active season (feeds the onboarding pool immediately)</span>
      </label>

      {error && <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}

      <button type="submit" disabled={saving || !name} className="btn-primary disabled:opacity-50">
        {saving ? "Provisioning…" : "Create League"}
      </button>
    </form>
  );
}
