"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, Loader2, CheckCircle2, Send } from "lucide-react";
import { submitDemoRequest } from "@/app/actions/leads";
import { useModalA11y } from "@/hooks/useModalA11y";

const ROLE_OPTIONS = [
  { value: "coach", label: "Coach" },
  { value: "director", label: "Athletics Director" },
  { value: "student", label: "Student" },
  { value: "other", label: "Other" },
] as const;

/** "Bring Fenrix to your school" lead-capture form, opened from the nav drawer. */
export function DemoRequestModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [schoolEmail, setSchoolEmail] = useState("");
  const [role, setRole] = useState<(typeof ROLE_OPTIONS)[number]["value"]>("coach");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  // Portal to document.body — the drawer's backdrop-blur ancestor is a
  // containing block for `position: fixed`, which would otherwise clip this.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const dialogRef = useRef<HTMLDivElement>(null);
  useModalA11y(dialogRef, mounted, onClose);

  async function submit() {
    setError("");
    setBusy(true);
    const res = await submitDemoRequest({ name, schoolEmail, role });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setDone(true);
  }

  if (!mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="demo-request-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-zinc-950 border border-fenrix-volt/25 shadow-2xl p-6 space-y-4 outline-none"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="demo-request-title" className="text-lg font-black text-white">
            Bring Fenrix to Your School
          </h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="grid place-items-center h-8 w-8 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 transition shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {done ? (
          <div className="py-6 text-center space-y-2">
            <CheckCircle2 className="h-10 w-10 text-fenrix-volt mx-auto" />
            <p className="font-bold text-white">Request sent</p>
            <p className="text-sm text-zinc-400">We&apos;ll follow up at {schoolEmail}.</p>
            <button onClick={onClose} className="btn-primary mt-2">Done</button>
          </div>
        ) : (
          <>
            <p className="text-sm text-zinc-400">
              Run automated tournaments, track live courtside stats, and showcase your players.
              Tell us a bit about your school and we&apos;ll reach out.
            </p>
            <div className="space-y-3">
              <div>
                <label className="label">Name</label>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
              </div>
              <div>
                <label className="label">School Email</label>
                <input
                  type="email"
                  className="input"
                  value={schoolEmail}
                  onChange={(e) => setSchoolEmail(e.target.value)}
                  placeholder="you@school.edu"
                />
              </div>
              <div>
                <label className="label">Role</label>
                <select className="input" value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
                  {ROLE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
            </div>

            {error && <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}

            <button
              type="button"
              onClick={submit}
              disabled={busy || !name.trim() || !schoolEmail.trim()}
              className="btn-primary gap-2 w-full justify-center disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Request a Demo
            </button>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
