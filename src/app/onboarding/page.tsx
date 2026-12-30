import { createClient } from "@/lib/supabase/server";
import type { School, Season } from "@/lib/supabase/types";
import { OnboardingFlow } from "./OnboardingFlow";
import { isSeasonLive } from "@/lib/utils/leagues";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ intro?: string }>;
}) {
  const supabase = await createClient();
  // ?intro=1 replays the welcome deck for returning users — the drawer's
  // "How Fenrix Works" entry points here.
  const { intro } = await searchParams;

  // Separate queries so a missing schools table never breaks the seasons fetch.
  const [{ data: seasonsRaw, error: seasonError }, { data: schoolsRaw }] = await Promise.all([
    supabase
      .from("seasons")
      .select("*, sport:sports(*)")
      .order("name"),
    supabase.from("schools").select("*").eq("is_active", true).order("name"),
  ]);

  if (seasonError) throw new Error("Could not load leagues.");
  // Backfill school onto seasons if the school_id column exists.
  const schools = (schoolsRaw ?? []) as School[];
  const schoolMap = new Map(schools.map((s) => [s.id, s]));
  const seasons = ((seasonsRaw ?? []) as Season[])
    // Standalone tournaments are one-off knockout events, not "leagues to follow".
    .filter((s) => !s.is_tournament && !s.is_friendlies && isSeasonLive(s))
    .map((s) => ({
      ...s,
      school: s.school_id ? schoolMap.get(s.school_id) : undefined,
    }));

  return <OnboardingFlow schools={schools} seasons={seasons} forceIntro={intro === "1"} />;
}
