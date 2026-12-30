import "server-only";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildRecapCardUrl } from "@/lib/cloudinary/recapCard";

export async function cacheRecapCard(matchId: string) {
  const supabase = createAdminClient();
  const url = buildRecapCardUrl(matchId);
  const saved = await supabase.from("matches").update({ recap_card_url: url }).eq("id", matchId).eq("status", "finished").select("id").single();
  if (saved.error) throw new Error("Card unavailable");

  return NextResponse.json({ url });
}
