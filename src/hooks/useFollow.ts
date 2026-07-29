"use client";

import { useEffect, useState, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { getVisitorId } from "@/lib/utils/visitorId";

const LEGACY_TEAMS_KEY = "followedTeams";
const LEGACY_MIGRATED_KEY = "fenrix_followed_teams_migrated";

type EntityType = "player" | "team";

/** One-time migration of the old localStorage-only team follows into Supabase. */
async function migrateLegacyTeamFollows(userId: string) {
  if (typeof window === "undefined") return;
  if (localStorage.getItem(LEGACY_MIGRATED_KEY)) return;
  localStorage.setItem(LEGACY_MIGRATED_KEY, "1");

  try {
    const stored = localStorage.getItem(LEGACY_TEAMS_KEY);
    if (!stored) return;
    const teamIds: string[] = JSON.parse(stored);
    if (!Array.isArray(teamIds) || teamIds.length === 0) return;

    const supabase = createClient();
    await supabase.from("user_follows").upsert(
      teamIds.map((entity_id) => ({ user_id: userId, entity_type: "team" as const, entity_id })),
      { onConflict: "user_id,entity_type,entity_id", ignoreDuplicates: true }
    );
  } catch {
    // Corrupt legacy data — nothing to migrate, move on silently.
  }
}

/** Follow/unfollow a single player or team, backed by the `user_follows` table. */
export function useFollow(entityType: EntityType, entityId: string | undefined) {
  const [following, setFollowing] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!entityId) return;
    let cancelled = false;

    async function load() {
      const supabase = createClient();
      const userId = getVisitorId();
      await migrateLegacyTeamFollows(userId);

      const { data } = await supabase
        .from("user_follows")
        .select("id")
        .eq("user_id", userId)
        .eq("entity_type", entityType)
        .eq("entity_id", entityId)
        .maybeSingle();

      if (!cancelled) {
        setFollowing(!!data);
        setLoading(false);
      }
    }
    load();

    return () => {
      cancelled = true;
    };
  }, [entityType, entityId]);

  const toggle = useCallback(async () => {
    if (!entityId) return;
    const supabase = createClient();
    const userId = getVisitorId();
    const next = !following;
    setFollowing(next); // optimistic

    if (next) {
      const { error } = await supabase
        .from("user_follows")
        .insert({ user_id: userId, entity_type: entityType, entity_id: entityId });
      if (error) setFollowing(false);
    } else {
      const { error } = await supabase
        .from("user_follows")
        .delete()
        .eq("user_id", userId)
        .eq("entity_type", entityType)
        .eq("entity_id", entityId);
      if (error) setFollowing(true);
    }
  }, [entityType, entityId, following]);

  return { following, loading, toggle };
}
