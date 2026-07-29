"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Trash2, Loader2 } from "lucide-react";

type Result = { ok: boolean; error?: string };

/**
 * Reusable admin list-row control: a Hide/Show eye toggle plus an optional
 * red Delete button. Both take server actions (bound by the caller to the
 * right entity). Delete confirms first and surfaces guard errors (e.g. record
 * has history) via an alert so nothing is destroyed silently.
 */
export function AdminRowActions({
  id,
  isHidden,
  onToggle,
  onDelete,
  entityLabel = "record",
}: {
  id: string;
  isHidden: boolean;
  onToggle: (id: string, hidden: boolean) => Promise<Result>;
  onDelete?: (id: string) => Promise<Result>;
  entityLabel?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<null | "toggle" | "delete">(null);

  function run(kind: "toggle" | "delete", fn: () => Promise<Result>) {
    setBusy(kind);
    startTransition(async () => {
      const res = await fn();
      setBusy(null);
      if (!res.ok) {
        alert(res.error ?? "Action failed.");
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="flex items-center gap-1 shrink-0">
      <button
        type="button"
        onClick={() => run("toggle", () => onToggle(id, !isHidden))}
        disabled={pending}
        title={isHidden ? "Hidden from public — tap to show" : "Visible — tap to hide"}
        aria-label={isHidden ? "Show" : "Hide"}
        className="grid place-items-center h-8 w-8 rounded-lg text-zinc-400 hover:text-fenrix-volt hover:bg-white/5 transition disabled:opacity-40"
      >
        {busy === "toggle" ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : isHidden ? (
          <EyeOff className="h-4 w-4" />
        ) : (
          <Eye className="h-4 w-4" />
        )}
      </button>

      {onDelete && (
        <button
          type="button"
          onClick={() => {
            if (!confirm(`Delete this ${entityLabel}? This permanently removes it and cannot be undone.`)) return;
            run("delete", () => onDelete(id));
          }}
          disabled={pending}
          title="Delete permanently"
          aria-label="Delete"
          className="grid place-items-center h-8 w-8 rounded-lg text-zinc-400 hover:text-fenrix-crimson hover:bg-fenrix-crimson/10 transition disabled:opacity-40"
        >
          {busy === "delete" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
        </button>
      )}
    </div>
  );
}
