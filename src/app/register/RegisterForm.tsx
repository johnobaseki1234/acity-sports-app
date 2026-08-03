"use client";

import { useState, FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import type { ProfileRole } from "@/lib/supabase/types";

const ROLE_OPTIONS: { value: ProfileRole; label: string }[] = [
  { value: "coach", label: "Coach" },
  { value: "athlete", label: "Athlete" },
];

export function RegisterForm() {
  const [role, setRole] = useState<ProfileRole>("athlete");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const supabase = createClient();

    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/login`,
        data: { full_name: fullName, role },
      },
    });

    if (signUpError) {
      setError(signUpError.message);
      setLoading(false);
      return;
    }
    if (!data.user) {
      setError("Something went wrong creating your account. Please try again.");
      setLoading(false);
      return;
    }

    const { error: profileError } = await supabase.from("profiles").insert({
      id: data.user.id,
      email,
      full_name: fullName,
      role,
      status: "pending",
    });

    setLoading(false);
    if (profileError) {
      setError(profileError.message);
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <div className="text-center space-y-2">
        <p className="text-sm font-semibold text-fenrix-volt">Registration submitted.</p>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Check your email to confirm your address. An admin will review and approve your account before you can sign in.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="label">I am a...</label>
        <div className="grid grid-cols-2 gap-2">
          {ROLE_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => setRole(o.value)}
              className={`rounded-xl border px-3 py-2.5 text-sm font-bold transition-colors ${
                role === o.value
                  ? "border-fenrix-volt bg-fenrix-volt/10 text-fenrix-volt"
                  : "border-white/10 text-zinc-400 hover:border-white/20"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className="label">Full Name</label>
        <input className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} required autoComplete="name" />
      </div>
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
      <div>
        <label className="label">Password</label>
        <input
          type="password"
          className="input"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={6}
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
        disabled={loading}
        className="btn-primary w-full justify-center flex items-center gap-2 disabled:opacity-50"
      >
        {loading ? "Submitting…" : "Register"}
      </button>
      <p className="text-xs text-zinc-500 text-center">
        Your account needs admin approval before you can sign in.
      </p>
    </form>
  );
}
