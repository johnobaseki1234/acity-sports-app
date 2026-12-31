"use client";

import { MatchRetry } from "@/components/matches/MatchRetry";

export default function FixturesError() {
  return (
    <div className="space-y-5">
      <h1 className="text-4xl font-black tracking-tight text-white">Fixtures</h1>
      <MatchRetry message="The fixture schedule is temporarily unavailable." retry={async () => window.location.reload()} />
    </div>
  );
}
