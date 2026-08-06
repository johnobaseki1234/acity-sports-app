import { FileText } from "lucide-react";

export const metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center gap-2.5">
        <FileText className="h-7 w-7 text-fenrix-volt" />
        <h1 className="text-3xl font-black tracking-tight text-white">Terms</h1>
      </div>

      <div className="space-y-5 text-sm text-zinc-300 leading-relaxed">
        <p>
          Fenrix is provided to campus communities to track live scores, fixtures, and
          statistics. By using it, you agree to the basics below.
        </p>

        <section>
          <h2 className="font-bold text-white mb-1.5">Fair use</h2>
          <p>
            Don&apos;t attempt to disrupt the service, scrape it at scale, or misuse the
            scorer console if you&apos;re issued access to one — score honestly.
          </p>
        </section>

        <section>
          <h2 className="font-bold text-white mb-1.5">Accuracy</h2>
          <p>
            Live scores and stats are entered by volunteer scorers in real time. We work to
            keep the ledger accurate and auditable, but Fenrix isn&apos;t an official system
            of record for competition results unless your school designates it as one.
          </p>
        </section>

        <section>
          <h2 className="font-bold text-white mb-1.5">Changes</h2>
          <p>The platform is actively developed — features may change as the product evolves.</p>
        </section>
      </div>
    </div>
  );
}
