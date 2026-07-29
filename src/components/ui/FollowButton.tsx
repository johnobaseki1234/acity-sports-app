"use client";

import { Star } from "lucide-react";
import { useFollow } from "@/hooks/useFollow";

interface FollowButtonProps {
  entityType: "player" | "team";
  entityId: string;
  followLabel?: string;
  className?: string;
}

export default function FollowButton({ entityType, entityId, followLabel, className }: FollowButtonProps) {
  const { following, loading, toggle } = useFollow(entityType, entityId);
  const label = followLabel ?? (entityType === "team" ? "Follow Team" : "Follow Player");

  return (
    <button
      onClick={toggle}
      disabled={loading}
      className={
        className ??
        `mt-3 inline-flex items-center gap-2 h-12 px-5 rounded-2xl text-sm font-semibold transition-all duration-300 active:scale-95 disabled:opacity-60 ${
          following
            ? "bg-white/25 text-white border border-white/40 hover:bg-white/35"
            : "bg-fenrix-volt text-black hover:bg-fenrix-volt/90 shadow-lg"
        }`
      }
    >
      <Star className={`h-4 w-4 ${following ? "fill-white" : "fill-black"}`} />
      {following ? "Following" : label}
    </button>
  );
}
