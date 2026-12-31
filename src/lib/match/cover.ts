import type { SupabaseClient } from "@supabase/supabase-js";

export function coverImage(url: string | undefined, size: number) {
  if (!url || !/^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\/v\d+\/[\w./%-]+$/i.test(url)) return;
  return url.replace("/image/upload/", `/image/upload/f_jpg,q_auto,c_limit,w_${size},h_${size}/`);
}

export async function readMatchCovers(client: SupabaseClient, ids: string[]) {
  const covers: Record<string, string> = {};
  if (!ids.length) return covers;
  const { data } = await client.from("matches").select("id, match_photos(photo_url)")
    .in("id", ids)
    .order("created_at", { referencedTable: "match_photos", ascending: false })
    .order("id", { referencedTable: "match_photos", ascending: false })
    .limit(1, { referencedTable: "match_photos" });
  for (const match of data ?? []) {
    const url = coverImage(match.match_photos?.[0]?.photo_url, 1080);
    if (url) covers[match.id] = url;
  }
  return covers;
}

export function coverStyle(url?: string) {
  if (url) return {
    backgroundImage: `linear-gradient(0deg, rgba(0,0,0,.85), rgba(0,0,0,.48)), url("${url}")`,
    backgroundSize: "cover", backgroundPosition: "center 35%",
  };
}
