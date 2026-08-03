"use client";

import { useState } from "react";
import Image from "next/image";
import { X } from "lucide-react";
import { cloudinaryUrl } from "@/lib/cloudinary/image";
import type { MatchPhoto } from "@/lib/supabase/types";

/** Post-match photo grid (audit Fix 20). Only rendered when photos exist —
 *  the caller is responsible for that check. */
export function MatchPhotoGallery({ photos }: { photos: MatchPhoto[] }) {
  const [openPhoto, setOpenPhoto] = useState<MatchPhoto | null>(null);

  return (
    <div className="fx-surface p-4">
      <h2 className="fx-label mb-3">Photos</h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {photos.map((photo) => (
          <button
            key={photo.id}
            type="button"
            onClick={() => setOpenPhoto(photo)}
            className="relative aspect-square rounded-lg overflow-hidden border border-white/10 bg-white/5"
          >
            <Image
              src={cloudinaryUrl(photo.photo_url, { width: 800 })}
              alt={photo.caption ?? "Match photo"}
              fill
              sizes="(max-width: 640px) 50vw, 33vw"
              className="object-cover"
            />
          </button>
        ))}
      </div>

      {openPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setOpenPhoto(null)}
        >
          <button
            type="button"
            onClick={() => setOpenPhoto(null)}
            className="absolute top-4 right-4 grid place-items-center h-10 w-10 rounded-full bg-white/10 text-white"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="relative max-w-3xl w-full max-h-[80vh] aspect-square">
            <Image
              src={cloudinaryUrl(openPhoto.photo_url, { width: 1200 })}
              alt={openPhoto.caption ?? "Match photo"}
              fill
              sizes="100vw"
              className="object-contain"
            />
          </div>
          {openPhoto.caption && (
            <p className="absolute bottom-6 inset-x-0 text-center text-sm text-zinc-300">{openPhoto.caption}</p>
          )}
        </div>
      )}
    </div>
  );
}
