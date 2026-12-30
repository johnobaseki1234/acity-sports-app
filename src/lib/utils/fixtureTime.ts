// The Ghana pilot uses Africa/Accra (GMT year-round). A datetime-local
// value has no offset, so never parse it in the device or server zone.
export function fixtureInput(instant: string) {
  return new Date(instant).toISOString().slice(0, 16);
}

export function fixtureInstant(value: string, previous?: string) {
  // Preserve seconds on an unchanged fixture shown at minute precision.
  if (previous && fixtureInput(previous) === value) return previous;
  return new Date(value + "Z").toISOString();
}
