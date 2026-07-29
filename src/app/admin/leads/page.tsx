import { createClient } from "@/lib/supabase/server";
import { Inbox, Mail } from "lucide-react";
import { deleteDemoRequest } from "./actions";
import type { DemoRequest } from "@/lib/supabase/types";

const ROLE_LABEL: Record<DemoRequest["role"], string> = {
  coach: "Coach",
  director: "Athletics Director",
  student: "Student",
  other: "Other",
};

export default async function LeadsPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("demo_requests")
    .select("*")
    .order("created_at", { ascending: false });
  const leads = (data ?? []) as DemoRequest[];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-4xl font-black tracking-tight text-zinc-900 dark:text-white">Leads</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            &quot;Bring Fenrix to Your School&quot; submissions from the nav drawer. No email is sent —
            check back here.
          </p>
        </div>
        {leads.length > 0 && (
          <span className="text-xs font-bold bg-fenrix-volt/10 text-fenrix-volt px-3 py-1.5 rounded-full shrink-0">
            {leads.length} total
          </span>
        )}
      </div>

      {leads.length === 0 ? (
        <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl py-14 text-center shadow-lg">
          <div className="mx-auto mb-3 grid place-items-center h-16 w-16 rounded-3xl bg-fenrix-volt/10 text-fenrix-volt">
            <Inbox className="h-8 w-8" strokeWidth={1.75} />
          </div>
          <p className="text-zinc-500 dark:text-zinc-400">No demo requests yet.</p>
        </div>
      ) : (
        <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl divide-y divide-zinc-100 dark:divide-zinc-800 shadow-lg overflow-hidden">
          {leads.map((lead) => (
            <div key={lead.id} className="flex items-center justify-between px-5 py-4 gap-4">
              <div className="min-w-0">
                <div className="font-bold text-sm flex items-center gap-2 text-zinc-900 dark:text-white">
                  <span className="truncate">{lead.name}</span>
                  <span className="text-[11px] font-bold bg-fenrix-volt/10 text-fenrix-volt px-2 py-0.5 rounded-full shrink-0">
                    {ROLE_LABEL[lead.role]}
                  </span>
                </div>
                <div className="text-xs text-zinc-400 mt-0.5 flex items-center gap-1.5">
                  <Mail className="h-3 w-3 shrink-0" />
                  <a href={`mailto:${lead.school_email}`} className="hover:text-fenrix-volt hover:underline truncate">
                    {lead.school_email}
                  </a>
                  <span className="shrink-0">· {new Date(lead.created_at).toLocaleString()}</span>
                </div>
              </div>
              <form
                action={async () => {
                  "use server";
                  await deleteDemoRequest(lead.id);
                }}
                className="shrink-0"
              >
                <button type="submit" className="text-sm font-semibold text-zinc-500 hover:text-fenrix-crimson transition-colors">
                  Delete
                </button>
              </form>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
