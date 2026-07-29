/** Fire-and-forget triggers for the push notification API routes — called
 * from the scorer console right after a match's status flips. Never awaited
 * by the caller; a failure here must not block scoring. */
export function notifyMatchStarted(matchId: string) {
  fetch("/api/notifications/match-started", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ matchId }),
  }).catch(() => {});
}

export function notifyMatchEnded(matchId: string) {
  fetch("/api/notifications/match-ended", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ matchId }),
  }).catch(() => {});
}

/** In-game key moments: football goals and basketball quarter-end scores. */
export function notifyKeyMoment(
  matchId: string,
  payload: { eventType: string; playerId?: string | null; playerName?: string | null; quarterNumber?: number }
) {
  fetch("/api/notifications/key-moment", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ matchId, ...payload }),
  }).catch(() => {});
}
