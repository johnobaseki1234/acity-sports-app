type TransformOpts = {
  width?: number;
  height?: number;
  crop?: string;
  quality?: string;
};

/**
 * Injects a Cloudinary transform segment into a res.cloudinary.com URL.
 * Non-Cloudinary URLs (Supabase Storage, arbitrary external links) pass
 * through untouched so existing records keep displaying correctly.
 */
export function cloudinaryUrl(src: string, opts: TransformOpts = {}): string {
  if (!src || !src.includes("res.cloudinary.com")) {
    return src;
  }

  const { width, height, crop = "fill", quality = "auto" } = opts;
  const transforms = ["f_auto", `q_${quality}`];
  if (width) transforms.push(`w_${width}`, `c_${crop}`);
  if (height) transforms.push(`h_${height}`);
  const transformSegment = transforms.join(",");

  const uploadMarker = "/upload/";
  const markerIndex = src.indexOf(uploadMarker);
  if (markerIndex === -1) return src;

  const insertAt = markerIndex + uploadMarker.length;
  return `${src.slice(0, insertAt)}${transformSegment}/${src.slice(insertAt)}`;
}
