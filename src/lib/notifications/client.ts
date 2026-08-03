/** Fire-and-forget triggers for the push notification API routes — called
 * from the scorer console right after a match's status flips. Never awaited
 * by the caller; a failure here must not block scoring.
 *
 * Every route is now authorization-gated (see lib/auth/matchAccess.ts). An
 * authenticated console proves itself with the session cookie the browser
 * already sends; an anonymous /score/[token] device has no session, so it
 * forwards its match-scoped token instead. Passing `scorerToken` is therefore
 * required on the token path and harmless (ignored) on the authenticated one. */

type Trigger = { matchId: string; scorerToken?: string };

function post(path: string, body: Record<string, unknown>) {
  fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {});
}

export function notifyMatchStarted({ matchId, scorerToken }: Trigger) {
  post("/api/notifications/match-started", { matchId, scorerToken });
}

export function notifyMatchEnded({ matchId, scorerToken }: Trigger) {
  post("/api/notifications/match-ended", { matchId, scorerToken });
}

/** Generates and caches the match's WhatsApp/Instagram recap card. */
export function generateRecapCard({ matchId, scorerToken }: Trigger) {
  post(`/api/matches/${matchId}/recap-card`, { scorerToken });
}

/** In-game key moments: football goals and basketball quarter-end scores. */
export function notifyKeyMoment(
  { matchId, scorerToken }: Trigger,
  payload: { eventType: string; playerId?: string | null; playerName?: string | null; quarterNumber?: number }
) {
  post("/api/notifications/key-moment", { matchId, scorerToken, ...payload });
}

/**
 * Lets the competition lifecycle catch up once a match is final — seeds the
 * cup / Champions League if this was the last league fixture, and schedules
 * any bracket tie whose teams have just resolved.
 *
 * Goes through the service-role API route rather than the server action
 * directly: `tournament_nodes` writes are admin-only RLS, so a School_Scorer
 * finishing a match needs the write to happen server-side with the service
 * key. The route re-checks that this caller could write to `matchId` and that
 * the match belongs to `seasonId` before it touches anything.
 */
export function advanceCompetitions({ matchId, scorerToken }: Trigger, seasonId: string) {
  post("/api/competitions/sync", { seasonId, matchId, scorerToken });
}
