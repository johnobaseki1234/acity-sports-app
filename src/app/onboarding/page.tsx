import { createClient } from "@/lib/supabase/server";
import type { School, Season } from "@/lib/supabase/types";
import { OnboardingFlow } from "./OnboardingFlow";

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
  const [{ data: seasonsRaw }, { data: schoolsRaw }] = await Promise.all([
    supabase
      .from("seasons")
      .select("*, sport:sports(*)")
      .order("name"),
    supabase.from("schools").select("*").eq("is_active", true).order("name"),
  ]);

  // Backfill school onto seasons if the school_id column exists.
  const schools = (schoolsRaw ?? []) as School[];
  const schoolMap = new Map(schools.map((s) => [s.id, s]));
  const seasons = ((seasonsRaw ?? []) as Season[])
    // Standalone tournaments are one-off knockout events, not "leagues to follow".
    .filter((s) => !s.is_tournament)
    .map((s) => ({
      ...s,
      school: s.school_id ? schoolMap.get(s.school_id) : undefined,
    }));

  return <OnboardingFlow schools={schools} seasons={seasons} forceIntro={intro === "1"} />;
}
