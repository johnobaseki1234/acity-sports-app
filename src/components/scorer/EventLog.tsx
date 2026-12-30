import type { MatchEvent, Sport } from "@/lib/supabase/types";
import { EventIcon } from "@/components/ui/EventIcon";
import { humanizeEventType } from "@/lib/utils/humanizeEventType";
import { formatMatchTime } from "@/lib/utils/match";
import { foulDescription } from "@/lib/match/teamFouls";

type Props = {
  events: MatchEvent[];
  sport: Sport;
  /** When provided, non-system rows become tappable (scorer edit/void). */
  onSelectEvent?: (event: MatchEvent) => void;
};

export function EventLog({ events, sport, onSelectEvent }: Props) {
  if (events.length === 0) {
    return <p className="text-gray-500 text-sm text-center py-4">No events yet</p>;
  }

  return (
    <div className="space-y-1">
      {events.map((event) => (
        <EventRow key={event.id} event={event} sport={sport} onSelect={onSelectEvent} />
      ))}
    </div>
  );
}

function EventRow({
  event,
  sport,
  onSelect,
}: {
  event: MatchEvent;
  sport: Sport;
  onSelect?: (event: MatchEvent) => void;
}) {
  const config = sport.event_types.find((e) => e.type === event.event_type);

  const colorMap: Record<string, string> = {
    green: "text-green-400",
    yellow: "text-yellow-400",
    red: "text-red-400",
    blue: "text-blue-400",
    gray: "text-gray-400",
  };

  const isSystemEvent = ["half_start","half_end","match_end","quarter_start","quarter_end","set_start","set_end"].includes(event.event_type);

  if (isSystemEvent) {
    return (
      <div className="text-center py-1">
        <span className="text-xs text-gray-500 font-semibold uppercase">
          — {config?.label ?? humanizeEventType(event.event_type)} —
        </span>
      </div>
    );
  }

  const voided = Boolean(event.voided_at);

  const body = (
    <>
      <EventIcon type={event.event_type} className={`h-4 w-4 shrink-0 ${voided ? "text-gray-600" : colorMap[config?.color ?? "gray"]}`} />
      <div className="flex-1 min-w-0 text-left">
        <span className={`text-sm font-medium ${voided ? "text-gray-500 line-through" : colorMap[config?.color ?? "gray"]}`}>
          {config?.label ?? humanizeEventType(event.event_type)}
        </span>
        {event.player && (
          <span className={`text-sm ${voided ? "text-gray-600 line-through" : "text-gray-300"}`}> · #{event.player.jersey_number} {event.player.name}</span>
        )}
        <span className="text-xs text-gray-500 ml-1">({event.team?.short_name})</span>
        {sport.slug === "football" && foulDescription(event) && (
          <span className="block text-xs text-amber-200">{foulDescription(event)}</span>
        )}
      </div>
      {voided && <span className="text-[10px] font-black uppercase tracking-wider text-red-500/80 shrink-0">Void</span>}
      {!voided && (
        <span className="text-xs text-gray-500 shrink-0">
          {event.match_minute != null ? `${event.match_minute}'` : formatMatchTime(event.created_at)}
        </span>
      )}
    </>
  );

  if (onSelect) {
    return (
      <button
        onClick={() => onSelect(event)}
        className={`w-full flex items-center gap-2 rounded-lg px-3 py-2 transition-colors ${
          voided ? "bg-gray-800/50 hover:bg-gray-800" : "bg-gray-800 hover:bg-gray-700 active:bg-gray-600"
        }`}
      >
        {body}
      </button>
    );
  }

  return (
    <div className={`flex items-center gap-2 rounded-lg px-3 py-2 ${voided ? "bg-gray-800/50" : "bg-gray-800"}`}>
      {body}
    </div>
  );
}
