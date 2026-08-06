import Link from "next/link";
import { ArrowLeftRight, ArrowRight, StickyNote, ArrowDownLeft, ArrowUpRight, Lock, LockOpen } from "lucide-react";
import { createPublicClient } from "@/lib/supabase/public";
import { LeagueTags } from "@/components/home/LeagueTags";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { isSeasonLive } from "@/lib/utils/leagues";
import type { Season, Team, Transfer, TransferType } from "@/lib/supabase/types";

export const metadata = { title: "Transfers", description: "Browse the transfer market, recruit free agents and track squad movement across Fenrix leagues." };

// Transfer/registration data is identical for every visitor and changes on
// the order of minutes, not seconds — cache and revalidate at most once a
// minute instead of a cold round trip per hit (audit fix 9). Was on the
// cookie-bound server client + force-dynamic, which made the M4 caching
// infra a no-op here even though nothing on this page is per-user.
export const revalidate = 60;

const TRANSFER_SELECT = `
  *,
  player:players(*),
  from_team:teams!transfers_from_team_id_fkey(*),
  to_team:teams!transfers_to_team_id_fkey(*),
  season:seasons(*, sport:sports(*))
`;

// Collegiate roster-movement framing — no professional free-agency / contracts.
const TYPE_STYLES: Record<TransferType, string> = {
  permanent: "bg-fenrix-volt/10 text-fenrix-volt border-fenrix-volt/25",
  loan: "bg-blue-500/10 text-blue-400 border-blue-500/25",
  free: "bg-zinc-500/10 text-zinc-300 border-zinc-500/25",
};

const TYPE_LABELS: Record<TransferType, string> = {
  permanent: "Transfer",
  loan: "Loan",
  free: "Registration",
};

export default async function TransfersPage({
  searchParams,
}: {
  searchParams: Promise<{ league?: string }>;
}) {
  const { league } = await searchParams;
  const supabase = createPublicClient();

  let query = supabase
    .from("transfers")
    .select(TRANSFER_SELECT)
    .order("transfer_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(100);
  if (league) query = query.eq("season_id", league);

  const [{ data: transferRows }, { data: seasonRows }, { data: settingsRaw }] = await Promise.all([
    query,
    supabase.from("seasons").select("*, sport:sports(*)").eq("is_active", true),
    supabase.from("site_settings").select("transfer_window_open").eq("id", 1).maybeSingle(),
  ]);

  const transfers = (transferRows ?? []) as unknown as Transfer[];
  // Cups / super-cups are embedded stages, not standalone leagues — keep them
  // out of the transfer league filter (and friendlies containers too).
  const seasons = ((seasonRows ?? []) as Season[])
    .filter(isSeasonLive)
    .filter((s) => !s.is_friendlies && !s.is_tournament);
  const windowOpen = settingsRaw?.transfer_window_open !== false;

  const incoming = transfers.filter((t) => !!t.to_team_id).length;
  const outgoing = transfers.filter((t) => !t.to_team_id).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2.5 text-3xl font-black tracking-tight text-white">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-fenrix-volt text-black">
            <ArrowLeftRight className="h-5 w-5" strokeWidth={2.5} />
          </span>
          Transfers
        </h1>
        <p className="mt-1.5 text-sm text-zinc-400">
          Roster movement across the campus network — registrations, incoming and outgoing players.
        </p>
      </div>

      {/* Window status */}
      <div
        className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold ${
          windowOpen
            ? "border-fenrix-volt/25 bg-fenrix-volt/[0.06] text-fenrix-volt"
            : "border-white/10 bg-zinc-900/70 text-zinc-400"
        }`}
      >
        {windowOpen ? <LockOpen className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
        {windowOpen
          ? "Registration window is OPEN — coaches can register and sign players from their Coach Console."
          : "Registration window is CLOSED — no new roster moves until the league office reopens it."}
      </div>

      {/* Summary tiles */}
      <div className="grid grid-cols-3 gap-3">
        <SummaryTile Icon={ArrowLeftRight} label="Total Moves" value={transfers.length} />
        <SummaryTile Icon={ArrowDownLeft} label="Incoming" value={incoming} />
        <SummaryTile Icon={ArrowUpRight} label="Outgoing" value={outgoing} />
      </div>

      <LeagueTags mode="filter" seasons={seasons} basePath="/transfers" activeSeasonId={league} />

      {transfers.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-zinc-900/70 py-16 text-center">
          <ArrowLeftRight className="h-10 w-10 text-zinc-700 mx-auto mb-3" />
          <p className="font-semibold text-zinc-500">No roster moves logged yet</p>
          <p className="text-sm text-zinc-600 mt-1">
            {league
              ? "No moves in this league so far — check the other leagues."
              : "Registrations and transfers will appear here as coaches confirm them."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {transfers.map((t) => (
            <TransferCard key={t.id} transfer={t} />
          ))}
        </div>
      )}
    </div>
  );
}

function SummaryTile({ Icon, label, value }: { Icon: typeof ArrowLeftRight; label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-3.5 text-center">
      <Icon className="h-4 w-4 text-fenrix-volt mx-auto mb-1.5" />
      <div className="text-2xl font-black tabular-nums text-white">{value}</div>
      <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 mt-0.5">{label}</div>
    </div>
  );
}

function TransferCard({ transfer }: { transfer: Transfer }) {
  const player = transfer.player;
  const date = new Date(transfer.transfer_date).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4 sm:p-5">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        {/* Player identity */}
        <Link href={player ? `/player/${player.id}` : "#"} className="group flex items-center gap-3 sm:w-56 shrink-0 min-w-0">
          {player?.photo_url ? (
            <div className="relative h-14 w-14 shrink-0 rounded-xl overflow-hidden bg-zinc-800 border border-white/10">
              <RemoteImage src={player.photo_url} alt="" className="object-cover" sizes="56px" />
            </div>
          ) : (
            <span
              className="grid h-14 w-14 shrink-0 place-items-center rounded-xl text-sm font-black text-white border border-white/10"
              style={{ background: transfer.to_team?.primary_color ?? "#27272a" }}
            >
              #{player?.jersey_number ?? "00"}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-black text-white group-hover:text-fenrix-volt transition-colors">
              {player?.name ?? "Unknown player"}
            </p>
            <p className="text-xs text-zinc-500 mt-0.5">
              {player?.position || "—"} · {date}
            </p>
          </div>
        </Link>

        {/* From → To */}
        <div className="flex-1 flex items-center justify-center gap-3 min-w-0">
          <TransferTeam team={transfer.from_team} fallback="New Registration" align="right" />
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-fenrix-volt/10 border border-fenrix-volt/25 text-fenrix-volt">
            <ArrowRight className="h-4 w-4" strokeWidth={2.5} />
          </span>
          <TransferTeam team={transfer.to_team} fallback="Left Roster" align="left" />
        </div>

        {/* Type badge */}
        <div className="shrink-0 flex sm:flex-col items-center gap-2">
          <span className={`inline-flex items-center rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-wider ${TYPE_STYLES[transfer.transfer_type]}`}>
            {TYPE_LABELS[transfer.transfer_type]}
          </span>
        </div>
      </div>

      {transfer.notes && (
        <p className="mt-3 flex items-start gap-1.5 text-xs text-zinc-400 border-t border-white/5 pt-3">
          <StickyNote className="h-3.5 w-3.5 shrink-0 text-zinc-600 mt-[1px]" />
          {transfer.notes}
        </p>
      )}
    </div>
  );
}

function TransferTeam({ team, fallback, align }: { team?: Team; fallback: string; align: "left" | "right" }) {
  const logo = team?.logo_url ? (
    <div className="relative h-9 w-9 shrink-0 rounded-lg overflow-hidden bg-white/5 border border-white/10">
      <RemoteImage src={team.logo_url} alt="" className="object-contain" sizes="36px" />
    </div>
  ) : (
    <span
      className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[10px] font-black text-white"
      style={{ background: team?.primary_color ?? "#3f3f46" }}
    >
      {team?.short_name?.slice(0, 3).toUpperCase() ?? "—"}
    </span>
  );
  const name = (
    <span className="truncate text-xs font-bold text-zinc-200">{team?.name ?? fallback}</span>
  );
  return (
    <div className={`flex items-center gap-2 min-w-0 flex-1 ${align === "right" ? "justify-end" : "justify-start"}`}>
      {align === "right" ? (<>{name}{logo}</>) : (<>{logo}{name}</>)}
    </div>
  );
}
