import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { getUserRole } from "@/lib/supabase/roles";
import { ScrollText } from "lucide-react";

export const metadata = { title: "Audit Log — Fenrix Admin" };
export const dynamic = "force-dynamic";

type AuditRow = {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  entity_label: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
};

/** Human-readable label for an action verb. */
const ACTION_TONE: Record<string, string> = {
  delete: "text-fenrix-crimson",
  reset: "text-fenrix-crimson",
  hide: "text-amber-400",
  archive: "text-amber-400",
};

function toneFor(action: string): string {
  for (const [key, cls] of Object.entries(ACTION_TONE)) {
    if (action.includes(key)) return cls;
  }
  return "text-zinc-300";
}

export default async function AuditLogPage() {
  // Page-level guard mirrors every other admin route; the underlying table is
  // also admin-read-only by RLS (phase-bn), so this is defence in depth.
  const { role } = await getUserRole();
  if (role !== "System_Admin") redirect("/");

  const supabase = await createClient();
  const { data } = await supabase
    .from("admin_audit_log")
    .select("id, action, entity_type, entity_id, entity_label, details, created_at")
    .order("created_at", { ascending: false })
    .limit(200);

  const rows = (data ?? []) as AuditRow[];

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2.5 text-4xl font-black tracking-tight text-zinc-900 dark:text-white">
          <ScrollText className="h-8 w-8 text-fenrix-volt" /> Audit Log
        </h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1.5">
          Every destructive and match-changing admin action, newest first. The trail is
          append-only — entries can be read here but never edited or removed.
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-zinc-900/70 py-14 text-center">
          <ScrollText className="mx-auto mb-3 h-9 w-9 text-zinc-700" />
          <p className="font-semibold text-zinc-500">No actions logged yet</p>
          <p className="text-sm text-zinc-600 mt-1">
            Entries appear here once the phase-bn migration is applied and an admin acts.
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl border border-white/10 bg-zinc-900/70 px-4 py-2.5"
            >
              <span className={`font-mono text-xs font-black uppercase tracking-wider ${toneFor(r.action)}`}>
                {r.action}
              </span>
              <span className="text-sm font-semibold text-zinc-200">
                {r.entity_label ?? r.entity_type}
              </span>
              {r.entity_label && (
                <span className="text-[11px] text-zinc-600">{r.entity_type}</span>
              )}
              <span className="ml-auto text-[11px] tabular-nums text-zinc-500">
                {new Date(r.created_at).toLocaleString("en-GH", {
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
              {r.details && Object.keys(r.details).length > 0 && (
                <span className="w-full font-mono text-[11px] text-zinc-500">
                  {Object.entries(r.details)
                    .map(([k, v]) => `${k}: ${String(v)}`)
                    .join(" · ")}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
