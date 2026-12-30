"use client";

import { useEffect, useState, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";

const STORAGE_KEY = "fenrix_league_ids";
const ONBOARDING_KEY = "fenrix_onboarding_done";

/**
 * A user's "Leagues of Interest" (selected season ids from the optional
 * /onboarding preferences screen). localStorage is the source of truth so
 * filtering works instantly for every visitor, signed in or not — mirroring
 * the existing useFollowedTeams pattern. If a Supabase session exists,
 * selections are also best-effort synced to `user_preferences` for
 * cross-device persistence. Visiting /onboarding is entirely optional —
 * no preferences saved here means every active league shows by default.
 */
export function useLeagueOfInterest() {
  const [leagueIds, setLeagueIds] = useState<string[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    function read() {
      try {
        const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
        setLeagueIds(Array.isArray(parsed) && parsed.every(id => typeof id === "string")
          ? [...new Set<string>(parsed)] : []);
      } catch {
        setLeagueIds([]);
      }
      setReady(true);
    }
    function changed(event: StorageEvent) {
      if (event.key === STORAGE_KEY || event.key === null) read();
    }
    read();
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);

  const saveSelection = useCallback((ids: string[]) => {
    setLeagueIds(ids);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
      localStorage.setItem(ONBOARDING_KEY, "1");
    } catch {
      return false;
    }

    // Best-effort cross-device sync — never blocks the local experience.
    (async () => {
      const supabase = createClient();
      const { data } = await supabase.auth.getUser();
      if (!data.user) return;
      await supabase.from("user_preferences").upsert({
        user_id: data.user.id,
        favorite_season_ids: ids,
        onboarding_completed: true,
        updated_at: new Date().toISOString(),
      });
    })().catch(() => { /* The device already has the selection. */ });
    return true;
  }, []);

  const toggleLeague = useCallback(
    (seasonId: string) => {
      const updated = leagueIds.includes(seasonId)
        ? leagueIds.filter((id) => id !== seasonId)
        : [...leagueIds, seasonId];
      saveSelection(updated);
    },
    [leagueIds, saveSelection]
  );

  return { leagueIds, ready, saveSelection, toggleLeague };
}
