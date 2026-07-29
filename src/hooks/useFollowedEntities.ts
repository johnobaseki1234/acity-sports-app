"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getVisitorId } from "@/lib/utils/visitorId";

export type FollowRow = { entity_type: "player" | "team"; entity_id: string };

/** All players/teams the current visitor follows — for the Following page. */
export function useFollowedEntities() {
  const [follows, setFollows] = useState<FollowRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const userId = getVisitorId();
      const { data } = await supabase
        .from("user_follows")
        .select("entity_type, entity_id")
        .eq("user_id", userId);
      setFollows((data ?? []) as FollowRow[]);
      setLoading(false);
    }
    load();
  }, []);

  return { follows, loading };
}
