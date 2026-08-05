"use client";

import { useRef, useState, DragEvent, ChangeEvent } from "react";
import { uploadToCloudinary } from "@/lib/cloudinary/upload";
import { cloudinaryUrl } from "@/lib/cloudinary/image";
import { RemoteImage } from "@/components/ui/RemoteImage";

interface Props {
  folder: string;
  currentUrl?: string;
  onUpload: (url: string) => void;
  label?: string;
}

export function MediaUpload({ folder, currentUrl, onUpload, label = "Image" }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const displayUrl = preview ?? (currentUrl ? cloudinaryUrl(currentUrl, { width: 160 }) : "");

  async function handleFile(file: File | undefined | null) {
    if (!file) return;
    setError("");

    if (!file.type.startsWith("image/")) {
      setError("Please choose an image file.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Image must be smaller than 5MB.");
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setPreview(objectUrl);
    setUploading(true);

    try {
      const url = await uploadToCloudinary(file, folder);
      onUpload(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
      setPreview(null);
    } finally {
      setUploading(false);
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    handleFile(e.dataTransfer.files?.[0]);
  }

  function handleInputChange(e: ChangeEvent<HTMLInputElement>) {
    handleFile(e.target.files?.[0]);
  }

  return (
    <div>
      <label className="label">{label}</label>
      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        className={`relative flex items-center gap-4 rounded-2xl border-2 border-dashed p-4 cursor-pointer transition-colors ${
          dragOver ? "border-fenrix-volt bg-fenrix-volt/10" : "border-white/10 bg-white/5 hover:border-fenrix-volt/50"
        }`}
        style={{ backgroundColor: dragOver ? undefined : "rgba(13, 14, 16, 0.4)" }}
      >
        <div className="relative w-16 h-16 rounded-xl border border-white/10 bg-fenrix-charcoal overflow-hidden flex items-center justify-center shrink-0">
          {displayUrl ? (
            <RemoteImage src={displayUrl} alt="" className="object-cover" sizes="64px" />
          ) : (
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">None</span>
          )}
        </div>
        <div className="flex-1 min-w-0">
          {uploading ? (
            <p className="text-sm font-semibold text-fenrix-volt">Uploading…</p>
          ) : (
            <>
              <p className="text-sm font-semibold text-zinc-200">Drag & drop an image, or click to browse</p>
              <p className="text-xs text-zinc-500 mt-0.5">PNG, JPG, WEBP — up to 5MB</p>
            </>
          )}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleInputChange}
        />
      </div>
      {error && <p className="text-xs text-fenrix-crimson mt-1.5">{error}</p>}
    </div>
  );
}
