"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MediaUpload } from "@/components/admin/MediaUpload";
import type { ContentType, SiteContent } from "@/lib/supabase/types";

const TYPE_OPTIONS: { value: ContentType; label: string }[] = [
  { value: "hero_spotlight", label: "Hero Spotlight (tournament / ad banner)" },
  { value: "announcement", label: "Campus Announcement" },
  { value: "editorial_feature", label: "Editorial Feature (recap / player spotlight)" },
];

function toDateInputValue(iso?: string | null) {
  if (!iso) return "";
  return new Date(iso).toISOString().slice(0, 10);
}

export function ContentForm({ content }: { content?: SiteContent }) {
  const router = useRouter();
  const isEdit = !!content;

  const [form, setForm] = useState({
    type: content?.type ?? ("hero_spotlight" as ContentType),
    title: content?.title ?? "",
    subtitle: content?.subtitle ?? "",
    body: content?.body ?? "",
    image_url: content?.image_url ?? "",
    cta_label: content?.cta_label ?? "",
    cta_href: content?.cta_href ?? "",
    is_active: content?.is_active ?? true,
    priority: content?.priority ?? 0,
    expires_at: toDateInputValue(content?.expires_at),
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function set<K extends keyof typeof form>(field: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");

    if (form.image_url && !form.image_url.includes("res.cloudinary.com")) {
      setError("Image must be uploaded through the picker above — pasted or external URLs aren't accepted.");
      return;
    }

    setSaving(true);
    const supabase = createClient();

    const payload = {
      type: form.type,
      title: form.title,
      subtitle: form.subtitle || null,
      body: form.body || null,
      image_url: form.image_url || null,
      cta_label: form.cta_label || null,
      cta_href: form.cta_href || null,
      is_active: form.is_active,
      priority: Number(form.priority) || 0,
      // Date input gives a bare "YYYY-MM-DD", which Date() parses as UTC
      // midnight (the START of that day) — pin it to the END of day instead,
      // so "expires on the 12th" actually stays live through the 12th.
      expires_at: form.expires_at ? new Date(`${form.expires_at}T23:59:59.999`).toISOString() : null,
      updated_at: new Date().toISOString(),
    };

    const { error } = isEdit
      ? await supabase.from("site_content").update(payload).eq("id", content.id)
      : await supabase.from("site_content").insert(payload);

    if (error) {
      setError(error.message);
      setSaving(false);
      return;
    }
    router.push("/admin/content");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 bg-zinc-900/70 backdrop-blur-xl rounded-xl border border-white/10 p-6">
      <div>
        <label className="label">Content Type</label>
        <select className="input" value={form.type} onChange={(e) => set("type", e.target.value as ContentType)} required>
          {TYPE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="label">Title</label>
        <input className="input" value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Inter-Hall Finals Kick Off Friday" required />
      </div>
      <div>
        <label className="label">Subtitle</label>
        <input className="input" value={form.subtitle} onChange={(e) => set("subtitle", e.target.value)} placeholder="Short supporting line" />
      </div>
      <div>
        <label className="label">Body</label>
        <textarea className="input" rows={4} value={form.body} onChange={(e) => set("body", e.target.value)} placeholder="Full text (optional — used as excerpt fallback if no subtitle)" />
      </div>
      <MediaUpload
        folder="content"
        currentUrl={form.image_url}
        onUpload={(url) => set("image_url", url)}
        label="Image"
      />
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label">CTA Label</label>
          <input className="input" value={form.cta_label} onChange={(e) => set("cta_label", e.target.value)} placeholder="e.g. View Fixtures" />
        </div>
        <div>
          <label className="label">CTA Link</label>
          <input className="input" value={form.cta_href} onChange={(e) => set("cta_href", e.target.value)} placeholder="/fixtures" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label">Priority (higher shows first)</label>
          <input type="number" className="input" value={form.priority} onChange={(e) => set("priority", Number(e.target.value))} />
        </div>
        <div>
          <label className="label">Expires On (optional)</label>
          <input type="date" className="input" value={form.expires_at} onChange={(e) => set("expires_at", e.target.value)} />
        </div>
      </div>
      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={form.is_active} onChange={(e) => set("is_active", e.target.checked)} className="w-4 h-4 rounded" />
        <span className="text-sm font-medium text-zinc-300">Live (visible to visitors)</span>
      </label>

      {error && <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}

      <div className="flex gap-3 pt-2">
        <button type="submit" disabled={saving} className="btn-primary disabled:opacity-50">
          {saving ? "Saving…" : isEdit ? "Save Changes" : "Create Content"}
        </button>
        <button type="button" onClick={() => router.back()} className="btn-ghost">Cancel</button>
      </div>
    </form>
  );
}
