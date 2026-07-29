// Desktop scoring hotkeys for the basketball scorer console.
//
// Layout philosophy: home team = top keyboard row, away team = the row directly
// below it, so each hand "owns" a team and fingers rest naturally.
//
//   Event      Home   Away
//   Shot (2/3)  Q      A
//   Rebound     W      S
//   Assist      E      D
//   Steal       R      F
//   Block       T      G
//   Foul        Y      H
//   Turnover    U      J
//
// Shot sub-flow keys: 2 / 3 pick the shot value, M / X pick made / miss.

export type EventSlot =
  | "shot" | "rebound" | "assist" | "steal" | "block" | "foul" | "turnover";

// slot -> underlying event-type slug ("shot" is special: opens the 2/3 flow).
export const SLOT_EVENT: Record<EventSlot, string | null> = {
  shot: null,
  rebound: "rebound",
  assist: "assist",
  steal: "steal",
  block: "block",
  foul: "foul",
  turnover: "turnover",
};

export const SLOT_LABELS: { slot: EventSlot; label: string }[] = [
  { slot: "shot", label: "Shot (2 / 3)" },
  { slot: "rebound", label: "Rebound" },
  { slot: "assist", label: "Assist" },
  { slot: "steal", label: "Steal" },
  { slot: "block", label: "Block" },
  { slot: "foul", label: "Foul" },
  { slot: "turnover", label: "Turnover" },
];

// Control actions used inside the shot flow.
export type ControlAction = "shot_2" | "shot_3" | "made" | "miss";

export const CONTROL_LABELS: { action: ControlAction; label: string }[] = [
  { action: "shot_2", label: "2-Point shot" },
  { action: "shot_3", label: "3-Point shot" },
  { action: "made", label: "Made" },
  { action: "miss", label: "Missed" },
];

export type Keymap = Record<string, string>;

export const DEFAULT_KEYMAP: Keymap = {
  home_shot: "q", home_rebound: "w", home_assist: "e", home_steal: "r", home_block: "t", home_foul: "y", home_turnover: "u",
  away_shot: "a", away_rebound: "s", away_assist: "d", away_steal: "f", away_block: "g", away_foul: "h", away_turnover: "j",
  shot_2: "2", shot_3: "3", made: "m", miss: "x",
};

const STORAGE_KEY = "fenrix-scorer-keymap";

export function loadKeymap(): Keymap {
  if (typeof window === "undefined") return { ...DEFAULT_KEYMAP };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULT_KEYMAP, ...JSON.parse(raw) } : { ...DEFAULT_KEYMAP };
  } catch {
    return { ...DEFAULT_KEYMAP };
  }
}

export function saveKeymap(map: Keymap): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* ignore quota / private-mode errors */
  }
}

/** Build a key -> action reverse lookup (lowercased). */
export function reverseKeymap(map: Keymap): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [action, key] of Object.entries(map)) {
    if (key) out[key.toLowerCase()] = action;
  }
  return out;
}
