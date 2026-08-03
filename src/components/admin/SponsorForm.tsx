"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MediaUpload } from "@/components/admin/MediaUpload";
import type { SponsorSlot } from "@/lib/supabase/types";

export function SponsorForm({ sponsor }: { sponsor?: SponsorSlot }) {
  const router = useRouter();
  const isEdit = !!sponsor;

  const [form, setForm] = useState({
    slot_name: sponsor?.slot_name ?? "footer",
    sponsor_name: sponsor?.sponsor_name ?? "",
    logo_url: sponsor?.logo_url ?? "",
    link_url: sponsor?.link_url ?? "",
    is_active: sponsor?.is_active ?? true,
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function set<K extends keyof typeof form>(field: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    const supabase = createClient();

    const payload = {
      slot_name: form.slot_name.trim() || "footer",
      sponsor_name: form.sponsor_name.trim(),
      logo_url: form.logo_url || null,
      link_url: form.link_url.trim() || null,
      is_active: form.is_active,
      updated_at: new Date().toISOString(),
    };

    const { error } = isEdit
      ? await supabase.from("sponsor_slots").update(payload).eq("id", sponsor.id)
      : await supabase.from("sponsor_slots").insert(payload);

    if (error) {
      setError(error.message);
      setSaving(false);
      return;
    }
    router.push("/admin/sponsors");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 bg-zinc-900/70 backdrop-blur-xl rounded-xl border border-white/10 p-6">
      <div>
        <label className="label">Slot</label>
        <input className="input" value={form.slot_name} onChange={(e) => set("slot_name", e.target.value)} placeholder="footer" required />
        <p className="text-xs text-zinc-500 mt-1">Where this sponsor renders. Only one active sponsor per slot is shown.</p>
      </div>
      <div>
        <label className="label">Sponsor Name</label>
        <input className="input" value={form.sponsor_name} onChange={(e) => set("sponsor_name", e.target.value)} placeholder="e.g. GCB Bank" required />
      </div>
      <MediaUpload folder="sponsors" currentUrl={form.logo_url} onUpload={(url) => set("logo_url", url)} label="Logo" />
      <div>
        <label className="label">Link URL</label>
        <input className="input" value={form.link_url} onChange={(e) => set("link_url", e.target.value)} placeholder="https://..." />
      </div>
      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={form.is_active} onChange={(e) => set("is_active", e.target.checked)} className="w-4 h-4 rounded" />
        <span className="text-sm font-medium text-zinc-300">Live (visible on site)</span>
      </label>

      {error && <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}

      <div className="flex gap-3 pt-2">
        <button type="submit" disabled={saving} className="btn-primary disabled:opacity-50">
          {saving ? "Saving…" : isEdit ? "Save Changes" : "Create Sponsor"}
        </button>
        <button type="button" onClick={() => router.back()} className="btn-ghost">Cancel</button>
      </div>
    </form>
  );
}
