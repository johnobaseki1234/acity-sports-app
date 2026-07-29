"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const ONBOARDING_KEY = "fenrix_onboarding_done";

/** Silently redirects first-time visitors to /onboarding. Runs only on the client. */
export function OnboardingCheck() {
  const router = useRouter();

  useEffect(() => {
    try {
      if (!localStorage.getItem(ONBOARDING_KEY)) {
        router.replace("/onboarding");
      }
    } catch {
      // localStorage unavailable (private browsing, SSR guard) — skip.
    }
  }, [router]);

  return null;
}
