import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import { TeamForm } from "@/components/admin/TeamForm";
import { CoachLinkCard } from "@/components/admin/CoachLinkCard";
import { TeamStaffPanel } from "@/components/admin/TeamStaffPanel";
import type { Player, Season, Team, TeamStaff } from "@/lib/supabase/types";

export default async function EditTeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: team }, { data: seasons }, { data: assignments }, { data: coachToken }, { data: staff }, { data: roster }] =
    await Promise.all([
      supabase.from("teams").select("*").eq("id", id).single(),
      supabase.from("seasons").select("*, sport:sports(*)").eq("is_active", true).order("name"),
      supabase.from("season_teams").select("season_id").eq("team_id", id),
      // coach_access_token is deliberately excluded from the open teams SELECT
      // grant (phase-v) — only this admin-gated RPC can read it.
      supabase.rpc("admin_get_coach_token", { p_team_id: id }),
      supabase.from("team_staff").select("*").eq("team_id", id).eq("is_active", true),
      supabase
        .from("players")
        .select("*")
        .eq("team_id", id)
        .eq("is_active", true)
        .order("jersey_number", { ascending: true }),
    ]);
  if (!team) notFound();

  return (
    <div className="max-w-lg space-y-6">
      <div>
        <h1 className="text-2xl font-bold mb-6">Edit Team</h1>
        <TeamForm
          team={team as Team}
          seasons={(seasons ?? []) as Season[]}
          assignedSeasonIds={(assignments ?? []).map((a) => a.season_id as string)}
        />
      </div>
      <TeamStaffPanel
        teamId={id}
        staff={(staff ?? []) as TeamStaff[]}
        roster={(roster ?? []) as Player[]}
      />
      <CoachLinkCard teamId={id} token={coachToken as string | null} />
    </div>
  );
}
