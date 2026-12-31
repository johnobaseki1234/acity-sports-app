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
    setPendingUrl(url);
    setError("");
    setSaving(true);
    try {
      const res = await addMatchPhoto(matchId, url, caption);
      if (res.error) {
        setError("The photo uploaded, but the match could not be updated.");
        return;
      }
      setCaption("");
      setPendingUrl("");
    } catch {
      setError("Could not confirm the save. Refresh the gallery before retrying.");
    } finally {
      setSaving(false);
    }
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
          <p className="mb-4 text-sm text-zinc-300">Upload a match photo or player-of-the-game portrait. The latest photo appears behind the live score on Home and behind the final score in the shareable recap.</p>
          <label className="label" htmlFor="photo-caption">Caption (optional)</label>
          <input
            id="photo-caption" className="input"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="e.g. Full-time celebrations"
          />
        </div>
        {!pendingUrl && <MediaUpload folder="match-photos" onUpload={handleUpload} label="Upload match photo" />}
        {pendingUrl && !saving && <button type="button" className="btn-ghost" onClick={() => handleUpload(pendingUrl)}>Retry save</button>}
        {saving && <p className="text-xs text-fenrix-volt">Saving…</p>}
        {error && <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}
      </div>

      {photos.length === 0 ? (
        <p className="text-sm text-zinc-500 text-center py-8">No photos uploaded yet.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {photos.map((photo, index) => (
            <div key={photo.id} className="relative group aspect-square rounded-xl overflow-hidden border border-white/10 bg-white/5">
              <RemoteImage src={cloudinaryUrl(photo.photo_url, { width: 400 })} alt={photo.caption ?? ""} className="object-cover" sizes="(min-width: 640px) 33vw, 50vw" />
              {index === 0 && <span className="absolute left-2 top-2 rounded bg-black/80 px-2 py-1 text-xs font-bold text-white">Match cover</span>}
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
