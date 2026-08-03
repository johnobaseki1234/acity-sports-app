import { createPublicClient } from "@/lib/supabase/public";
import MonetizationBannerClient from "./MonetizationBannerClient";
import type { SponsorSlot } from "@/lib/supabase/types";

export default async function MonetizationBanner() {
  const supabase = createPublicClient();
  const { data } = await supabase
    .from("sponsor_slots")
    .select("*")
    .eq("slot_name", "footer")
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();

  return <MonetizationBannerClient sponsor={(data as SponsorSlot | null) ?? null} />;
}
