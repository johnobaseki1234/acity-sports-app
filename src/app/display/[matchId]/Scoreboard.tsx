"use client";

import { useEffect, useState, useRef } from "react";
import { Maximize, Minimize } from "lucide-react";
import { useDisplayMatch } from "./useDisplayMatch";
import { displayClock } from "./clock";
import { MatchHeader } from "@/components/matches/MatchHeader";
import { matchCompetitionName } from "@/lib/competitions/labels";
import { correctOwnGoals } from "@/lib/match/headerStats";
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

// Size the actual Match Center header to the screen, including its goal list.
function FitHeader({ children }: { children: React.ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const outer = frame.current!;
    const inner = header.current!;
    const fit = () => {
      inner.style.transform = "scale(" + Math.min(outer.clientWidth / inner.offsetWidth, outer.clientHeight / inner.offsetHeight) + ")";
    };
    const observer = new ResizeObserver(fit);
    observer.observe(outer);
    observer.observe(inner);
    fit();
    return () => observer.disconnect();
  }, []);
  return <div ref={frame} className={styles.frame}><div ref={header} className={styles.header}>{children}</div></div>;
}

export function Scoreboard({ matchId }: { matchId: string }) {
  const { match, now, connected, stale } = useDisplayMatch(matchId);
  const sport = match?.season?.sport;
  const clock = match && displayClock(match, now);
  const live = match?.status === "live";
  const playing = live || match?.status === "halftime";
  const shootout = sport?.slug === "football" && (match?.current_period ?? 0) >= 5;
  const status = match?.status === "finished" ? "Full time" : shootout ? "Penalties" :
    !live ? (match?.status === "halftime" ? clock?.time : clock?.label) : stale ? "--:--" : clock?.time;

  return (
    <div className={styles.board}>
      <div className={styles.controls}>
        <span role="status">{stale ? "Stale · reconnecting" : match && !connected ? "Periodic updates" : ""}</span>
        <ScreenControls />
      </div>
      {match && sport && clock ? (
        <FitHeader>
          <MatchHeader
            match={sport.slug === "football" ? correctOwnGoals(match, match.events) : match}
            sport={sport}
            isLive={playing}
            events={match.events}
            periodLabel={clock.label}
            displayStatus={
              <div className={styles.status}>
                <strong>{status}</strong>
                {playing && !shootout && <span>{clock.label}</span>}
              </div>
            }
          />
          <p className={styles.season}>{matchCompetitionName(match)}</p>
        </FitHeader>
      ) : (
        <p className="m-auto text-center text-2xl font-bold">
          {stale ? "Waiting for match data…" : match === undefined ? "Loading scoreboard…" : "Match unavailable"}
        </p>
      )}
    </div>
  );
}
