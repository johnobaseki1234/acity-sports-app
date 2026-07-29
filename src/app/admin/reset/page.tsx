import { ResetCompetitionPanel } from "@/components/admin/ResetCompetitionPanel";

export const metadata = { title: "Reset Competition Data — Fenrix Admin" };

export default function ResetPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-4xl font-black tracking-tight text-zinc-900 dark:text-white">Season Reset</h1>
        <p className="text-sm text-zinc-400 mt-1.5">
          Start a fresh season without rebuilding your league. Everything competitive is cleared;
          every identity record stays.
        </p>
      </div>
      <ResetCompetitionPanel />
    </div>
  );
}
