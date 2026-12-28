/** Pilot football plays 3-3-1 plus the keeper. Historical pitches use stored coordinates. */
export const FOOTBALL_FORMATION = [
  { id: "gk", label: "GK", x: 50, y: 88 },
  { id: "lb", label: "LB", x: 18, y: 64 },
  { id: "cb", label: "CB", x: 50, y: 64 },
  { id: "rb", label: "RB", x: 82, y: 64 },
  { id: "lm", label: "LM", x: 18, y: 40 },
  { id: "cm", label: "CM", x: 50, y: 40 },
  { id: "rm", label: "RM", x: 82, y: 40 },
  { id: "st", label: "ST", x: 50, y: 16 },
];

export const FOOTBALL_SIZE = FOOTBALL_FORMATION.length;
