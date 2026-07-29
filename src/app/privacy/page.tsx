import { ShieldCheck } from "lucide-react";

export const metadata = { title: "Privacy — Fenrix" };

export default function PrivacyPage() {
  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center gap-2.5">
        <ShieldCheck className="h-7 w-7 text-fenrix-volt" />
        <h1 className="text-3xl font-black tracking-tight text-white">Privacy</h1>
      </div>

      <div className="space-y-5 text-sm text-zinc-300 leading-relaxed">
        <p>
          Fenrix is a campus sports platform. This page describes, plainly, what data the
          app collects and why — it isn&apos;t a substitute for formal legal advice.
        </p>

        <section>
          <h2 className="font-bold text-white mb-1.5">No account required</h2>
          <p>
            Browsing scores, fixtures, standings, and player profiles requires no sign-up.
            Your browser is given an anonymous, random identifier (stored only in your own
            browser&apos;s local storage) so features like following a team or subscribing
            to notifications work without a name, email, or password.
          </p>
        </section>

        <section>
          <h2 className="font-bold text-white mb-1.5">What we store</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>Teams/players you follow, linked only to that anonymous browser identifier.</li>
            <li>A push-notification subscription, if you opt in — no personal details attached.</li>
            <li>If you submit the &quot;Bring Fenrix to your school&quot; form, we store the name,
              email, and role you provide so our team can follow up.</li>
          </ul>
        </section>

        <section>
          <h2 className="font-bold text-white mb-1.5">Match & scoring data</h2>
          <p>
            Live scores, events, and statistics entered by team scorers are public by design —
            that&apos;s the point of the platform. Admin and scorer accounts are separately
            authenticated and are the only accounts with elevated access.
          </p>
        </section>

        <section>
          <h2 className="font-bold text-white mb-1.5">Questions</h2>
          <p>Reach out to your school&apos;s Fenrix administrator with any privacy questions.</p>
        </section>
      </div>
    </div>
  );
}
