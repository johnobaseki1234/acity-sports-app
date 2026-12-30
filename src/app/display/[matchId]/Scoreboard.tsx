"use client";

import { useEffect, useState } from "react";
import { Maximize, Minimize } from "lucide-react";
import { useDisplayMatch, type DisplayTeam } from "./useDisplayMatch";
import { displayClock } from "./clock";
import styles from "./display.module.css";

function ScreenControls() {
  const [fullscreen, setFullscreen] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let stopped = false;
    async function keepAwake() {
      if (document.hidden || !navigator.wakeLock || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (stopped || document.hidden) await next.release();
        else lock = next;
      } catch { /* The device may decline when conserving battery. */ }
    }
    const changed = () => setFullscreen(!!document.fullscreenElement);
    changed();
    void keepAwake();
    document.addEventListener("visibilitychange", keepAwake);
    document.addEventListener("fullscreenchange", changed);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", keepAwake);
      document.removeEventListener("fullscreenchange", changed);
      void lock?.release();
    };
  }, []);

  async function toggle() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
      setUnavailable(false);
    } catch {
      setUnavailable(true);
    }
  }
  return (
    <button type="button" onClick={toggle} className={styles.expand}>
      {fullscreen ? <Minimize /> : <Maximize />}
      {unavailable ? "Fullscreen unavailable" : fullscreen ? "Exit fullscreen" : "Fullscreen"}
    </button>
  );
}

function Side({ team, score, side }: { team: DisplayTeam | null; score: number; side: string }) {
  const [broken, setBroken] = useState("");
  const name = team?.name || side;
  const logo = team?.logo_url;
  return (
    <section className={styles.side} aria-label={side}>
      {logo && logo !== broken ? (
        // Team assets come from multiple public hosts and may be missing.
        // eslint-disable-next-line @next/next/no-img-element
        <img className={styles.crest} src={logo} referrerPolicy="no-referrer" alt="" onError={() => setBroken(logo)} />
      ) : (
        <div aria-hidden className={styles.crest}>{(team?.short_name || name).slice(0, 3).toUpperCase()}</div>
      )}
      <h2 className={styles.name} data-long={name.length > 20}>{name}</h2>
      <strong className={styles.score}>{score ?? 0}</strong>
    </section>
  );
}

export function Scoreboard({ matchId }: { matchId: string }) {
  const { match, now, connected, stale } = useDisplayMatch(matchId);
  const clock = match && displayClock(match, now);
  const status = stale ? "Stale · reconnecting" : !match ? "" :
    match.status === "finished" ? "Final" : !connected ? "Periodic updates" :
    match.status === "halftime" ? "Break" : match.status;

  return (
    <div className={styles.board}>
      <header className={styles.bar}>
        <h1 className={styles.brand}>FEN<span className="text-fenrix-volt">RIX</span></h1>
        <div role="status" className={styles.state} data-warning={stale || !connected}>{status}</div>
        <ScreenControls />
      </header>
      {match && clock ? (
        <div className={styles.field} data-wide={Math.max(match.home_score, match.away_score) >= 100}>
          <Side team={match.home} score={match.home_score} side="Home" />
          <div className={styles.center}>
            <div className={styles.period}>{clock.label}</div>
            <div className={styles.clock} data-long={clock.time.length > 5}>{stale ? "--:--" : clock.time}</div>
            <div className={styles.sport}>{match.season?.sport?.slug}</div>
          </div>
          <Side team={match.away} score={match.away_score} side="Away" />
        </div>
      ) : (
        <p className="m-auto text-center text-2xl font-bold">
          {stale ? "Waiting for match data…" : match === null ? "Match unavailable" : "Loading scoreboard…"}
        </p>
      )}
    </div>
  );
}
