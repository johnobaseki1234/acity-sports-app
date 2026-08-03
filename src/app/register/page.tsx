import { Trophy } from "lucide-react";
import { RegisterForm } from "./RegisterForm";

// NOTE: add https://fenrix-sports.vercel.app/register (and the localhost
// equivalent for local testing) to Supabase Dashboard -> Authentication ->
// URL Configuration -> Redirect URLs, so the signup confirmation email's
// link is allowed to land back on this app.
export default function RegisterPage() {
  return (
    <div className="min-h-screen bg-fenrix-charcoal flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm bg-white/90 dark:bg-zinc-900/90 backdrop-blur-xl rounded-3xl p-8 shadow-2xl border border-white/20">
        <div className="text-center mb-8">
          <div className="mx-auto mb-3 grid place-items-center h-14 w-14 rounded-2xl bg-fenrix-volt text-black shadow-lg shadow-fenrix-volt/25">
            <Trophy className="h-7 w-7" strokeWidth={2.25} />
          </div>
          <h1 className="text-2xl font-black tracking-tight text-zinc-900 dark:text-white">
            FEN<span className="text-fenrix-volt">RIX</span>
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">Coach / Athlete Registration</p>
        </div>
        <RegisterForm />
      </div>
    </div>
  );
}
