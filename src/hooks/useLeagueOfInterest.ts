"use client";

import { useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import type { UserPreferences } from "@/lib/supabase/types";

const GUEST = "fenrix_league_ids";
const DONE = "fenrix_onboarding_done";
const CHANGE = "fenrix_league_change";
type State = {
  leagueIds: string[];
  ready: boolean;
  account: string | null;
  failed: boolean;
  completed: boolean;
  saving: boolean;
};
const initial: State = { leagueIds: [], ready: false, account: null, failed: false, completed: false, saving: false };
let state = initial;
let version = 0;
let stop: (() => void) | undefined;
const listeners = new Set<() => void>();

function publish(next: State) {
  state = next;
  listeners.forEach(notify => notify());
}

function uniqueIds(value: unknown) {
  return Array.isArray(value) && value.every(id => typeof id === "string")
    ? [...new Set<string>(value)] : [];
}

function guest() {
  let completed = false;
  let leagueIds: string[] = [];
  try {
    completed = !!localStorage.getItem(DONE);
    leagueIds = uniqueIds(JSON.parse(localStorage.getItem(GUEST) ?? "[]"));
  } catch { /* Malformed picks or private browsing. */ }
  publish({ ...initial, ready: true, completed, leagueIds });
}

// Share one request between the drawer, standings, stats and picker. Never
// upload guest picks on login or leave another account's picks in guest storage.
async function load(account: string | null) {
  const request = ++version;
  if (!account) return guest();
  const same = state.account === account;
  if (!same || state.failed) publish({ ...initial, account });
  try {
    const { data, error } = await createClient().from("user_preferences")
      .select("followed_leagues").eq("user_id", account).abortSignal(AbortSignal.timeout(10000)).maybeSingle();
    if (request !== version) return;
    if (error) throw error;
    publish({ ...initial, account, ready: true, completed: !!data, leagueIds: uniqueIds(data?.followed_leagues) });
  } catch {
    if (request === version) publish({ ...state, account, ready: true, failed: true });
  }
}

function refresh() {
  if (state.ready && !state.saving) void load(state.account);
}

function start() {
  const { data } = createClient().auth.onAuthStateChange((event, session) => {
    const account = session?.user.id ?? null;
    if (account === state.account && state.ready && event !== "SIGNED_OUT") return;
    // Leave the auth callback before starting a request that needs the session.
    const request = ++version;
    if (account !== state.account) publish({ ...initial, account });
    queueMicrotask(() => { if (request === version) void load(account); });
  });
  const focus = () => { if (state.account) refresh(); };
  const storage = (event: StorageEvent) => {
    if (event.key === null || event.key === (state.account ? CHANGE : GUEST)) refresh();
  };
  window.addEventListener("storage", storage);
  window.addEventListener("focus", focus);
  window.addEventListener("online", focus);
  return () => {
    data.subscription.unsubscribe();
    window.removeEventListener("storage", storage);
    window.removeEventListener("focus", focus);
    window.removeEventListener("online", focus);
    version++;
    state = initial;
  };
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  if (listeners.size === 1) stop = start();
  return () => {
    listeners.delete(notify);
    if (!listeners.size) stop?.();
  };
}

async function saveSelection(ids: string[], expected: State) {
  if (state !== expected || !state.ready || state.failed || state.saving) return false;
  const account = state.account;
  const leagueIds = uniqueIds(ids);
  if (!account) {
    try {
      localStorage.setItem(GUEST, JSON.stringify(leagueIds));
      localStorage.setItem(DONE, "1");
      guest();
      return true;
    } catch { return false; }
  }
  const request = ++version;
  publish({ ...state, saving: true });
  try {
    const row: UserPreferences = {
      user_id: account,
      followed_leagues: leagueIds,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await createClient().from("user_preferences")
      .upsert(row, { onConflict: "user_id" }).select("followed_leagues")
      .abortSignal(AbortSignal.timeout(10000)).single();
    if (request !== version) return false;
    if (error || !data || JSON.stringify(data.followed_leagues) !== JSON.stringify(leagueIds)) throw new Error();
    publish({ ...initial, account, ready: true, completed: true, leagueIds });
    try { localStorage.setItem(CHANGE, String(Date.now())); } catch { /* Account save succeeded. */ }
    return true;
  } catch {
    if (request === version) publish({ ...state, saving: false });
    return false;
  }
}

export function useLeagueOfInterest() {
  const snapshot = useSyncExternalStore(subscribe, () => state, () => initial);
  return {
    ...snapshot, refresh,
    saveSelection: (ids: string[]) => saveSelection(ids, snapshot),
  };
}
