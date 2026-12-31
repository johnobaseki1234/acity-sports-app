"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { useLeagueOfInterest } from "@/hooks/useLeagueOfInterest";

/** Silently redirects first-time visitors to /onboarding. Runs only on the client. */
export function OnboardingCheck() {
  const router = useRouter();
  const { ready, completed, failed, account } = useLeagueOfInterest();

  useEffect(() => {
    if (!ready || failed || completed) return;
    try {
      if (!account && localStorage.getItem("fenrix_onboarding_done")) return;
      router.replace("/onboarding");
    } catch { /* Private browsing. */ }
  }, [router, ready, completed, failed, account]);

  return null;
}
