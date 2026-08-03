/**
 * Backward-compatible re-export. The monolithic football+basketball console
 * that used to live here (audit Fix 22) was split into FootballScorerConsole
 * and BasketballScorerConsole, sharing their cross-cutting logic (offline
 * queue, realtime sync, event commit/undo, captaincy, match control) via
 * useScorerEngine in src/lib/scorer/. ScorerConsoleRouter picks the right
 * one — and volleyball's — by sport. Prefer importing ScorerConsoleRouter
 * directly in new code; this shim exists only so any lingering import of
 * `ScorerConsole` keeps working.
 */
export { ScorerConsoleRouter as ScorerConsole } from "./ScorerConsoleRouter";
export type { ScorerRole } from "./ScorerConsoleRouter";
