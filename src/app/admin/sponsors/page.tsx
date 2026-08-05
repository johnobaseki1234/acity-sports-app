import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { Plus, Sparkles } from "lucide-react";
import { deleteSponsor, toggleSponsorActive } from "./actions";
import type { SponsorSlot } from "@/lib/supabase/types";
import { RemoteImage } from "@/components/ui/RemoteImage";

export default async function SponsorsPage() {
  const supabase = await createClient();
  const { data } = await supabase.from("sponsor_slots").select("*").order("slot_name").order("created_at", { ascending: false });
  const items = (data ?? []) as SponsorSlot[];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-4xl font-black tracking-tight text-zinc-900 dark:text-white">Sponsors</h1>
        <Link href="/admin/sponsors/new" className="btn-primary gap-2"><Plus className="h-4 w-4" /> New Sponsor</Link>
      </div>

      {items.length === 0 ? (
        <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl py-14 text-center shadow-lg">
          <div className="mx-auto mb-3 grid place-items-center h-16 w-16 rounded-3xl bg-fenrix-volt/10 text-fenrix-volt">
            <Sparkles className="h-8 w-8" strokeWidth={1.75} />
          </div>
          <p className="text-zinc-500 dark:text-zinc-400">
            No sponsors yet. The footer falls back to &ldquo;Powered by Fenrix Partners&rdquo; until you add one.
          </p>
        </div>
      ) : (
        <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl divide-y divide-zinc-100 dark:divide-zinc-800 shadow-lg overflow-hidden">
          {items.map((item) => (
            <div key={item.id} className="flex items-center justify-between px-5 py-4 gap-4">
              <div className="min-w-0 flex items-center gap-3">
                {item.logo_url ? (
                  <div className="relative w-10 h-10 rounded-lg overflow-hidden border border-white/10 shrink-0">
                    <RemoteImage src={item.logo_url} alt="" className="object-cover" sizes="40px" />
                  </div>
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-white/5 border border-white/10 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="font-bold text-sm flex items-center gap-2 text-zinc-900 dark:text-white">
                    <span className="text-[11px] font-bold bg-fenrix-volt/10 text-fenrix-volt px-2 py-0.5 rounded-full shrink-0">
                      {item.slot_name}
                    </span>
                    <span className="truncate">{item.sponsor_name}</span>
                    {item.is_active ? (
                      <span className="text-[11px] font-bold bg-green-100 dark:bg-green-500/20 text-green-700 dark:text-green-300 px-2 py-0.5 rounded-full shrink-0">Live</span>
                    ) : (
                      <span className="text-[11px] font-bold bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 px-2 py-0.5 rounded-full shrink-0">Draft</span>
                    )}
                  </div>
                  {item.link_url && <div className="text-xs text-zinc-400 mt-0.5 truncate">{item.link_url}</div>}
                </div>
              </div>
              <div className="flex items-center gap-4 shrink-0">
                <form
                  action={async () => {
                    "use server";
                    await toggleSponsorActive(item.id, !item.is_active);
                  }}
                >
                  <button type="submit" className="text-sm font-semibold text-zinc-500 hover:text-fenrix-volt transition-colors">
                    {item.is_active ? "Unpublish" : "Publish"}
                  </button>
                </form>
                <Link href={`/admin/sponsors/${item.id}`} className="text-sm font-semibold text-fenrix-volt hover:underline">
                  Edit
                </Link>
                <form
                  action={async () => {
                    "use server";
                    await deleteSponsor(item.id);
                  }}
                >
                  <button type="submit" className="text-sm font-semibold text-zinc-500 hover:text-fenrix-crimson transition-colors">
                    Delete
                  </button>
                </form>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
