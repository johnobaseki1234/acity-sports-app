"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import { approveProfile, rejectProfile } from "@/app/admin/users/actions";
import type { Profile } from "@/lib/supabase/types";

const ROLE_LABEL: Record<Profile["role"], string> = { coach: "Coach", athlete: "Athlete" };

export function PendingAccountsPanel({ profiles }: { profiles: Profile[] }) {
  const [busyId, setBusyId] = useState<string | null>(null);

  async function handleApprove(id: string) {
    setBusyId(id);
    await approveProfile(id);
    setBusyId(null);
  }

  async function handleReject(id: string) {
    if (!confirm("Reject this application? The account will be deleted.")) return;
    setBusyId(id);
    await rejectProfile(id);
    setBusyId(null);
  }

  if (profiles.length === 0) {
    return <p className="text-sm text-zinc-500 text-center py-8">No pending registrations.</p>;
  }

  return (
    <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl divide-y divide-zinc-100 dark:divide-zinc-800 shadow-lg overflow-hidden">
      {profiles.map((profile) => (
        <div key={profile.id} className="flex items-center justify-between px-5 py-4 gap-4">
          <div className="min-w-0">
            <div className="font-bold text-sm flex items-center gap-2 text-zinc-900 dark:text-white">
              <span className="text-[11px] font-bold bg-fenrix-volt/10 text-fenrix-volt px-2 py-0.5 rounded-full shrink-0">
                {ROLE_LABEL[profile.role]}
              </span>
              <span className="truncate">{profile.full_name}</span>
            </div>
            <div className="text-xs text-zinc-400 mt-0.5 truncate">{profile.email}</div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleApprove(profile.id)}
              disabled={busyId === profile.id}
              className="fx-tap inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold uppercase tracking-wider text-green-400 bg-green-500/10 hover:bg-green-500/20 transition-colors disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" /> Approve
            </button>
            <button
              type="button"
              onClick={() => handleReject(profile.id)}
              disabled={busyId === profile.id}
              className="fx-tap inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold uppercase tracking-wider text-fenrix-crimson bg-fenrix-crimson/10 hover:bg-fenrix-crimson/20 transition-colors disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" /> Reject
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
