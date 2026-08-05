"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { MediaUpload } from "@/components/admin/MediaUpload";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { cloudinaryUrl } from "@/lib/cloudinary/image";
import { addMatchPhoto, deleteMatchPhoto } from "@/app/admin/matches/[id]/photos/actions";
import type { MatchPhoto } from "@/lib/supabase/types";

export function MatchPhotosPanel({ matchId, photos }: { matchId: string; photos: MatchPhoto[] }) {
  const [caption, setCaption] = useState("");
  const [pendingUrl, setPendingUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleUpload(url: string) {
    setError("");
    setSaving(true);
    const res = await addMatchPhoto(matchId, url, caption);
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setCaption("");
    setPendingUrl("");
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    await deleteMatchPhoto(id, matchId);
    setDeletingId(null);
  }

  return (
    <div className="space-y-6">
      <div className="bg-zinc-900/70 backdrop-blur-xl rounded-xl border border-white/10 p-6 space-y-4">
        <div>
          <label className="label">Caption (optional)</label>
          <input
            className="input"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="e.g. Full-time celebrations"
          />
        </div>
        <MediaUpload folder="match-photos" currentUrl={pendingUrl} onUpload={handleUpload} label="Upload Photo" />
        {saving && <p className="text-xs text-fenrix-volt">Saving…</p>}
        {error && <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}
      </div>

      {photos.length === 0 ? (
        <p className="text-sm text-zinc-500 text-center py-8">No photos uploaded yet.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {photos.map((photo) => (
            <div key={photo.id} className="relative group aspect-square rounded-xl overflow-hidden border border-white/10 bg-white/5">
              <RemoteImage src={cloudinaryUrl(photo.photo_url, { width: 400 })} alt={photo.caption ?? ""} className="object-cover" sizes="(min-width: 640px) 33vw, 50vw" />
              {photo.caption && (
                <p className="absolute bottom-0 inset-x-0 bg-black/60 text-white text-xs px-2 py-1 truncate">{photo.caption}</p>
              )}
              <button
                type="button"
                onClick={() => handleDelete(photo.id)}
                disabled={deletingId === photo.id}
                className="absolute top-1.5 right-1.5 grid place-items-center h-7 w-7 rounded-full bg-black/70 text-fenrix-crimson opacity-0 group-hover:opacity-100 transition-opacity disabled:opacity-50"
                aria-label="Delete photo"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
