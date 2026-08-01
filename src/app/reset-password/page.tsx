import { Suspense } from "react";
import { KeyRound } from "lucide-react";
import { ResetPasswordForm } from "./ResetPasswordForm";

/**
 * Landing page for the Supabase recovery deep-link (audit M13). Opening the
 * emailed link establishes a short-lived recovery session; this page lets the
 * user set a new password with `supabase.auth.updateUser`.
 */
export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen bg-fenrix-charcoal flex items-center justify-center px-4">
      <div className="w-full max-w-sm bg-white/90 dark:bg-zinc-900/90 backdrop-blur-xl rounded-3xl p-8 shadow-2xl border border-white/20">
        <div className="text-center mb-8">
          <div className="mx-auto mb-3 grid place-items-center h-14 w-14 rounded-2xl bg-fenrix-volt text-black shadow-lg shadow-fenrix-volt/25">
            <KeyRound className="h-7 w-7" strokeWidth={2.25} />
          </div>
          <h1 className="text-2xl font-black tracking-tight text-zinc-900 dark:text-white">
            Set a new password
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            Choose a new password for your Fenrix account.
          </p>
        </div>
        <Suspense>
          <ResetPasswordForm />
        </Suspense>
      </div>
    </div>
  );
}
