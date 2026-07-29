type MatchEventRow = {
  event_type: string;
  team_id: string;
  player_id: string | null;
  assist_player_id: string | null;
  player?: { name: string } | null;
  assist_player?: { name: string } | null;
};

type TeamInfo = { id: string; name: string; short_name: string };

type RecapInput = {
  sportSlug: string;
  homeTeam: TeamInfo;
  awayTeam: TeamInfo;
  homeScore: number;
  awayScore: number;
  events: MatchEventRow[];
};

type PlayerLine = { name: string; teamId: string; stats: Record<string, number> };

function tallyPlayers(events: MatchEventRow[], sportSlug: string): PlayerLine[] {
  const byPlayer = new Map<string, PlayerLine>();

  function bump(playerId: string | null, name: string | undefined, teamId: string, key: string, amount = 1) {
    if (!playerId || !name) return;
    if (!byPlayer.has(playerId)) byPlayer.set(playerId, { name, teamId, stats: {} });
    const line = byPlayer.get(playerId)!;
    line.stats[key] = (line.stats[key] ?? 0) + amount;
  }

  for (const e of events) {
    if (sportSlug === "basketball") {
      if (e.event_type === "points_2") bump(e.player_id, e.player?.name, e.team_id, "points", 2);
      if (e.event_type === "points_3") bump(e.player_id, e.player?.name, e.team_id, "points", 3);
      if (e.event_type === "free_throw_made") bump(e.player_id, e.player?.name, e.team_id, "points", 1);
      if (["rebound", "rebound_offensive", "rebound_defensive"].includes(e.event_type))
        bump(e.player_id, e.player?.name, e.team_id, "rebounds");
      // Basketball assists are attributed via assist_player_id on the scoring
      // event (AssistPicker), the same as football below — never a standalone
      // event type, which was a dead/unreachable path (phase-bf audit).
      bump(e.assist_player_id, e.assist_player?.name, e.team_id, "assists");
      if (e.event_type === "steal") bump(e.player_id, e.player?.name, e.team_id, "steals");
      if (e.event_type === "block") bump(e.player_id, e.player?.name, e.team_id, "blocks");
    }
    if (sportSlug === "football") {
      if (e.event_type === "goal" || e.event_type === "penalty_scored") bump(e.player_id, e.player?.name, e.team_id, "goals");
      bump(e.assist_player_id, e.assist_player?.name, e.team_id, "assists");
    }
  }

  return [...byPlayer.values()];
}

function winnerLoser(input: RecapInput) {
  const homeWon = input.homeScore > input.awayScore;
  const draw = input.homeScore === input.awayScore;
  return {
    draw,
    winner: homeWon ? input.homeTeam : input.awayTeam,
    loser: homeWon ? input.awayTeam : input.homeTeam,
    winnerScore: homeWon ? input.homeScore : input.awayScore,
    loserScore: homeWon ? input.awayScore : input.homeScore,
  };
}

/** Deterministic fallback recap — used when no LLM key is configured. */
function templateRecap(input: RecapInput): { title: string; body: string } {
  const players = tallyPlayers(input.events, input.sportSlug);
  const { draw, winner, loser, winnerScore, loserScore } = winnerLoser(input);

  if (input.sportSlug === "basketball") {
    const standout = [...players].sort((a, b) => {
      const doubles = (l: PlayerLine) => Object.values(l.stats).filter((v) => v >= 10).length;
      return doubles(b) - doubles(a) || (b.stats.points ?? 0) - (a.stats.points ?? 0);
    })[0];
    const doubleCount = standout ? Object.values(standout.stats).filter((v) => v >= 10).length : 0;

    if (standout && doubleCount >= 3) {
      return {
        title: "Triple-double!",
        body: `${standout.name} records a triple-double (${standout.stats.points ?? 0} PTS, ${standout.stats.rebounds ?? 0} REB, ${standout.stats.assists ?? 0} AST) as ${winner.name} beat ${loser.name} ${winnerScore}-${loserScore}.`,
      };
    }
    if (standout && doubleCount >= 2) {
      return {
        title: "Double-double",
        body: `${standout.name} posts a double-double in ${winner.name}'s ${winnerScore}-${loserScore} win over ${loser.name}.`,
      };
    }
    if (standout?.stats.points) {
      return {
        title: "Final score",
        body: `${standout.name} drops ${standout.stats.points} as ${winner.name} defeat ${loser.name} ${winnerScore}-${loserScore}.`,
      };
    }
    return { title: "Final score", body: `${winner.name} defeat ${loser.name} ${winnerScore}-${loserScore}.` };
  }

  // football
  const topScorer = [...players].sort((a, b) => (b.stats.goals ?? 0) - (a.stats.goals ?? 0))[0];
  if (draw) {
    return { title: "Full time", body: `${input.homeTeam.name} and ${input.awayTeam.name} draw ${winnerScore}-${loserScore}.` };
  }
  if (topScorer?.stats.goals && topScorer.stats.goals >= 2) {
    return {
      title: "Full time",
      body: `${topScorer.name} scores ${topScorer.stats.goals} as ${winner.name} defeat ${loser.name} ${winnerScore}-${loserScore}.`,
    };
  }
  return { title: "Full time", body: `${winner.name} defeat ${loser.name} ${winnerScore}-${loserScore}.` };
}

/** AI-generated recap via Anthropic Claude, when ANTHROPIC_API_KEY is set. */
async function aiRecap(input: RecapInput): Promise<{ title: string; body: string } | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;

  const players = tallyPlayers(input.events, input.sportSlug)
    .sort((a, b) => Object.values(b.stats).reduce((s, v) => s + v, 0) - Object.values(a.stats).reduce((s, v) => s + v, 0))
    .slice(0, 5)
    .map((p) => `${p.name}: ${Object.entries(p.stats).map(([k, v]) => `${v} ${k}`).join(", ")}`)
    .join("\n");

  const prompt = `Write ONE punchy sports notification sentence (max 140 characters, no hashtags, no emoji) recapping this college ${input.sportSlug} match. Style examples: "Jonathan from Veterans makes a triple double in the win against Snipers." / "Falcons defeat Slides 2-0 to reach the cup final."

Final score: ${input.homeTeam.name} ${input.homeScore} - ${input.awayScore} ${input.awayTeam.name}
Top performers this match:
${players || "(no standout stat lines)"}

Reply with just the sentence, nothing else.`;

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 100,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.content?.[0]?.text?.trim();
    if (!text) return null;
    return { title: "Full time", body: text };
  } catch {
    return null;
  }
}

export async function generateMatchRecap(input: RecapInput): Promise<{ title: string; body: string }> {
  const ai = await aiRecap(input);
  return ai ?? templateRecap(input);
}
