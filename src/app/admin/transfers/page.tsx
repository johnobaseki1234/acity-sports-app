import { createClient } from "@/lib/supabase/server";
import { TransferForm } from "./TransferForm";
import { TransferList } from "./TransferList";
import { RequestsPanel } from "./RequestsPanel";
import { ResetTransfersPanel } from "./ResetTransfersPanel";
import type { Player, Season, Team, Transfer, TransferRequest } from "@/lib/supabase/types";

export const metadata = { title: "Transfers — Admin" };

const TRANSFER_SELECT = `
  *,
  player:players(*),
  from_team:teams!transfers_from_team_id_fkey(*),
  to_team:teams!transfers_to_team_id_fkey(*)
`;

const REQUEST_SELECT = `
  *,
  player:players(*),
  source_team:teams!transfer_requests_source_team_id_fkey(*),
  destination_team:teams!transfer_requests_destination_team_id_fkey(*)
`;

export default async function AdminTransfersPage() {
  const supabase = await createClient();

  const [{ data: players }, { data: teams }, { data: seasons }, { data: transfers }, { data: requests }, { data: settings }] = await Promise.all([
    supabase.from("players").select("*, team:teams(*)").order("name"),
    supabase.from("teams").select("*").order("name"),
    supabase.from("seasons").select("*, sport:sports(*)").eq("is_active", true).order("name"),
    supabase.from("transfers").select(TRANSFER_SELECT).order("transfer_date", { ascending: false }).order("created_at", { ascending: false }).limit(50),
    supabase.from("transfer_requests").select(REQUEST_SELECT).order("created_at", { ascending: false }).limit(50),
    supabase.from("site_settings").select("transfer_window_open").eq("id", 1).maybeSingle(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-black tracking-tight text-zinc-900 dark:text-white">Transfers</h1>
        <p className="text-sm text-zinc-400 mt-1.5">
          Log player movement — every entry appears instantly on the public Transfers page.
        </p>
      </div>

      {/* Coach invites + window switch (phase-af) */}
      <RequestsPanel
        requests={(requests ?? []) as unknown as TransferRequest[]}
        windowOpen={settings?.transfer_window_open !== false}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <TransferForm
          players={(players ?? []) as Player[]}
          teams={(teams ?? []) as Team[]}
          seasons={(seasons ?? []) as Season[]}
        />
        <div className="space-y-3">
          <h2 className="text-sm font-black uppercase tracking-wider text-zinc-300">Recent Transfers</h2>
          <TransferList transfers={(transfers ?? []) as unknown as Transfer[]} />
        </div>
      </div>

      <ResetTransfersPanel />
    </div>
  );
}
