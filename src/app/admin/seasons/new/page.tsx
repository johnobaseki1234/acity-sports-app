import { createClient } from "@/lib/supabase/server";
import { SeasonForm } from "@/components/admin/SeasonForm";
import type { School, Season, Sport } from "@/lib/supabase/types";

export default async function NewSeasonPage() {
  const supabase = await createClient();
  const [{ data: sportsData }, { data: schoolsData }, { data: seasonsData }] = await Promise.all([
    supabase.from("sports").select("*").order("name"),
    supabase.from("schools").select("*").order("name"),
    supabase.from("seasons").select("*").eq("is_tournament", false).eq("is_friendlies", false).order("start_date", { ascending: false }),
  ]);
  const sports = (sportsData ?? []) as Sport[];
  const schools = (schoolsData ?? []) as School[];
  const priorSeasons = (seasonsData ?? []) as Season[];

  return (
    <div className="max-w-lg">
      <h1 className="text-2xl font-bold mb-6">New Season</h1>
      <SeasonForm sports={sports} schools={schools} priorSeasons={priorSeasons} />
    </div>
  );
}
