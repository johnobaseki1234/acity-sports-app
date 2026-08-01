"use client";

import { useEffect, useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

export function ResetPasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  // Guards against landing here without a recovery session (e.g. an expired or
  // already-used link) — updateUser would otherwise fail with a confusing error.
  const [ready, setReady] = useState<boolean | null>(null);

  useEffect(() => {
    const supabase = createClient();
    // The recovery token in the URL fragment is exchanged for a session by the
    // client library on load; confirm one exists before showing the form.
    supabase.auth.getSession().then(({ data }) => {
      setReady(Boolean(data.session));
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || session) setReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    setDone(true);
    setTimeout(() => router.push("/admin"), 1500);
  }

  if (ready === false) {
    return (
      <div className="space-y-4 text-center">
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          This reset link is invalid or has expired. Request a new one from the login page.
        </p>
        <Link href="/login" className="btn-primary w-full justify-center inline-flex">
          Back to login
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="bg-fenrix-volt/10 border border-fenrix-volt/30 text-fenrix-volt text-sm rounded-lg px-3 py-2 text-center">
        Password updated. Redirecting…
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="label">New password</label>
        <input
          type="password"
          className="input"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoComplete="new-password"
          placeholder="••••••••"
        />
      </div>
      <div>
        <label className="label">Confirm password</label>
        <input
          type="password"
          className="input"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          required
          autoComplete="new-password"
          placeholder="••••••••"
        />
      </div>

      {error && (
        <div className="bg-fenrix-crimson/10 border border-fenrix-crimson/30 text-fenrix-crimson text-sm rounded-lg px-3 py-2">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={loading || ready === null}
        className="btn-primary w-full justify-center flex items-center gap-2 disabled:opacity-50"
      >
        {loading ? "Updating…" : "Update password"}
      </button>
    </form>
  );
}
