import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { Plus, Megaphone } from "lucide-react";
import { deleteContent, toggleContentActive } from "./actions";
import { PromoControlsPanel } from "@/components/admin/PromoControlsPanel";
import { getTodayBoard } from "@/lib/utils/todayBoard";
import { BoardRetry } from "@/components/home/BoardRetry";
import type { ContentType, Season, SiteContent, SiteSettings } from "@/lib/supabase/types";

const TYPE_LABEL: Record<ContentType, string> = {
  hero_spotlight: "Hero Spotlight",
  announcement: "Announcement",
  editorial_feature: "Editorial Feature",
};

export default async function ContentPage() {
  const supabase = await createClient();
  const [{ data }, { data: settingsRaw }, { data: seasonsRaw }, todayBoard] = await Promise.all([
    supabase
      .from("site_content")
      .select("*")
      .order("type")
      .order("priority", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase.from("site_settings").select("*").eq("id", 1).maybeSingle(),
    supabase.from("seasons").select("*, sport:sports(*)").eq("is_active", true).order("name"),
    getTodayBoard(supabase),
  ]);
  const items = (data ?? []) as SiteContent[];
  const settings = (settingsRaw ?? null) as SiteSettings | null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-4xl font-black tracking-tight text-zinc-900 dark:text-white">Media & Content</h1>
        <Link href="/admin/content/new" className="btn-primary gap-2"><Plus className="h-4 w-4" /> New Content</Link>
      </div>

      {/* Homepage promo pipeline — countdown banner + featured tournament flyer */}
      {todayBoard.unavailable && <BoardRetry missing={todayBoard.unavailable} />}
      {settings && (
        <PromoControlsPanel
          settings={settings}
          seasons={((seasonsRaw ?? []) as Season[]).filter((s) => !s.is_friendlies)}
          bannerMatches={todayBoard.unavailable ? null : todayBoard.matches}
        />
      )}

      {items.length === 0 ? (
        <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl py-14 text-center shadow-lg">
          <div className="mx-auto mb-3 grid place-items-center h-16 w-16 rounded-3xl bg-fenrix-volt/10 text-fenrix-volt">
            <Megaphone className="h-8 w-8" strokeWidth={1.75} />
          </div>
          <p className="text-zinc-500 dark:text-zinc-400">
            No content yet. Create a hero spotlight, announcement, or editorial feature to populate the homepage.
          </p>
        </div>
      ) : (
        <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl divide-y divide-zinc-100 dark:divide-zinc-800 shadow-lg overflow-hidden">
          {items.map((item) => (
            <div key={item.id} className="flex items-center justify-between px-5 py-4 gap-4">
              <div className="min-w-0">
                <div className="font-bold text-sm flex items-center gap-2 text-zinc-900 dark:text-white">
                  <span className="text-[11px] font-bold bg-fenrix-volt/10 text-fenrix-volt px-2 py-0.5 rounded-full shrink-0">
                    {TYPE_LABEL[item.type]}
                  </span>
                  <span className="truncate">{item.title}</span>
                  {item.is_active ? (
                    <span className="text-[11px] font-bold bg-green-100 dark:bg-green-500/20 text-green-700 dark:text-green-300 px-2 py-0.5 rounded-full shrink-0">Live</span>
                  ) : (
                    <span className="text-[11px] font-bold bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 px-2 py-0.5 rounded-full shrink-0">Draft</span>
                  )}
                </div>
                <div className="text-xs text-zinc-400 mt-0.5">
                  Priority {item.priority} · Published {new Date(item.published_at).toLocaleDateString()}
                  {item.expires_at ? ` · Expires ${new Date(item.expires_at).toLocaleDateString()}` : ""}
                </div>
              </div>
              <div className="flex items-center gap-4 shrink-0">
                <form
                  action={async () => {
                    "use server";
                    await toggleContentActive(item.id, !item.is_active);
                  }}
                >
                  <button type="submit" className="text-sm font-semibold text-zinc-500 hover:text-fenrix-volt transition-colors">
                    {item.is_active ? "Unpublish" : "Publish"}
                  </button>
                </form>
                <Link href={`/admin/content/${item.id}`} className="text-sm font-semibold text-fenrix-volt hover:underline">
                  Edit
                </Link>
                <form
                  action={async () => {
                    "use server";
                    await deleteContent(item.id);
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
