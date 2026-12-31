import Link from "next/link";
import type { loadReadiness } from "@/lib/competitions/readiness";

export function SeasonReadiness({ report, football, squadSize }: {
  report: Awaited<ReturnType<typeof loadReadiness>>;
  football: boolean;
  squadSize?: number | null;
}) {
  return (
    <section className="mt-8 rounded-2xl border border-zinc-200 bg-white/80 p-5 dark:border-zinc-800 dark:bg-zinc-900/80">
      <h2 className="text-lg font-black">Roster check</h2>
      {!report ? (
        <p role="alert" className="mt-2 text-sm text-amber-500">Could not verify registrations. Reload and check for missing or duplicate teams before scheduling.</p>
      ) : (
        <>
          <p className="mt-1 text-sm font-semibold">{report.teams.length} active teams · {report.rows.length} registered</p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {football ? "8 starters including a keeper" : "5 starters"} per team. Current rosters only. Confirm eligibility before scheduling.
          </p>
          {football && squadSize !== 8 && (
            <p className="mt-2 text-sm text-amber-500">
              {squadSize == null ? "Season squad size is unset." : `Season lists ${squadSize} starters.`} Confirm 8-a-side before scheduling.
            </p>
          )}
          {report.rows.length > report.teams.length && (
            <p className="mt-2 text-sm text-amber-500">Inactive teams excluded from new draws: {report.rows.filter(r => r.team.is_active === false).map(r => r.team.name).join(", ")}</p>
          )}
          {!report.squads ? (
            <p role="alert" className="mt-3 text-sm text-amber-500">Player counts unavailable. Reload to check rosters.</p>
          ) : (
            <ul className="mt-3 divide-y divide-zinc-200 dark:divide-zinc-800">
              {report.squads.map(({ team, count, issues }) => (
                <li key={team.id} className="py-3 text-sm">
                  <div className="flex justify-between gap-3 font-semibold">
                    <span className="min-w-0 break-words">{team.name}</span>
                    <span className="shrink-0">{count} active</span>
                  </div>
                  {issues.length > 0 && <p className="mt-1 text-xs font-semibold text-amber-500">{issues.join(" · ")}</p>}
                </li>
              ))}
            </ul>
          )}
          <Link className="mt-2 inline-block text-sm font-bold underline underline-offset-4" href="/admin/players">Review players</Link>
        </>
      )}
    </section>
  );
}
