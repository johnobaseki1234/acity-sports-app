"use client";

import { useState, FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { loginDestination } from "@/lib/auth/routes";
import { createClient } from "@/lib/supabase/client";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirect = loginDestination(searchParams.get("redirect"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // Password recovery (audit M13): no self-serve reset existed, so a locked-out
  // scorer/admin needed a manual Supabase-dashboard intervention. This sends the
  // built-in recovery email, which deep-links back to /reset-password.
  const [mode, setMode] = useState<"signin" | "reset">("signin");
  const [notice, setNotice] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setNotice("");

    const supabase = createClient();

    if (mode === "reset") {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      setLoading(false);
      if (error) {
        setError(error.message);
        return;
      }
      // Deliberately generic — never reveal whether an email is registered.
      setNotice("If that email has an account, a reset link is on its way.");
      return;
    }

    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    router.push(redirect);
    router.refresh();
  }

  const isReset = mode === "reset";

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="label">Email</label>
        <input
          type="email"
          className="input"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoComplete="email"
          placeholder="you@example.com"
        />
      </div>
      {!isReset && (
        <div>
          <label className="label">Password</label>
          <input
            type="password"
            className="input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
            placeholder="••••••••"
          />
        </div>
      )}

      {error && (
        <div className="bg-fenrix-crimson/10 border border-fenrix-crimson/30 text-fenrix-crimson text-sm rounded-lg px-3 py-2">
          {error}
        </div>
      )}
      {notice && (
        <div className="bg-fenrix-volt/10 border border-fenrix-volt/30 text-fenrix-volt text-sm rounded-lg px-3 py-2">
          {notice}
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        className="btn-primary w-full justify-center flex items-center gap-2 disabled:opacity-50"
      >
        {loading
          ? isReset
            ? "Sending…"
            : "Signing in…"
          : isReset
            ? "Send reset link"
            : "Sign In"}
      </button>

      <button
        type="button"
        onClick={() => {
          setMode(isReset ? "signin" : "reset");
          setError("");
          setNotice("");
        }}
        className="w-full text-center text-xs font-semibold text-zinc-500 hover:text-fenrix-volt transition"
      >
        {isReset ? "← Back to sign in" : "Forgot password?"}
      </button>
    </form>
  );
}
