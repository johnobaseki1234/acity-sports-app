"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, BellOff, Inbox } from "lucide-react";
import { useModalA11y } from "@/hooks/useModalA11y";
import { usePushSubscription } from "@/hooks/usePushSubscription";
import { getInboxItems, markAllRead, subscribeToInbox, type InboxItem } from "@/lib/notifications/inbox";

function timeAgo(ts: number): string {
  const seconds = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/**
 * Header bell — reads the client-side inbox the service worker's push
 * handler populates (no server-side notifications table exists yet, see
 * FENRIX_AUDIT_V2 Fix 11). Volt badge on dark, matching the rest of the nav.
 */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<InboxItem[]>([]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const { subscribed, supported, subscribe } = usePushSubscription();

  useModalA11y(wrapRef, open, () => setOpen(false));

  useEffect(() => {
    getInboxItems().then(setItems).catch(() => {});
    return subscribeToInbox((item) => setItems((prev) => [item, ...prev].slice(0, 10)));
  }, []);

  // Outside click closes the panel — it isn't a full-screen modal, so a
  // backdrop would be the wrong affordance here.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const unreadCount = items.filter((i) => !i.read).length;

  function handleToggle() {
    const next = !open;
    setOpen(next);
    if (next && unreadCount > 0) {
      markAllRead().then(() => setItems((prev) => prev.map((i) => ({ ...i, read: true }))));
    }
  }

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        aria-expanded={open}
        className="fx-icon-btn relative"
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span
            aria-hidden
            className="absolute top-1 right-1 grid h-4 min-w-[16px] place-items-center rounded-full bg-fenrix-volt px-1 text-[9px] font-black leading-none text-black"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Notifications"
          tabIndex={-1}
          className="absolute right-0 top-full z-50 mt-2 w-[calc(100vw-2rem)] max-w-sm rounded-2xl border border-[color:var(--fenrix-line)] bg-fenrix-charcoal/95 backdrop-blur-xl shadow-2xl outline-none"
        >
          <div className="flex items-center justify-between border-b border-[color:var(--fenrix-line-soft)] px-4 py-3">
            <span className="fx-label text-white">Notifications</span>
            {supported && !subscribed && (
              <button
                type="button"
                onClick={() => subscribe()}
                className="fx-tap text-[11px] font-bold uppercase tracking-wider text-fenrix-volt hover:underline"
              >
                Enable
              </button>
            )}
          </div>

          <div className="max-h-[60vh] overflow-y-auto">
            {items.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                <Inbox className="h-6 w-6 text-zinc-600" />
                <p className="fx-meta text-zinc-500">
                  {supported ? "No notifications yet." : "Push isn't supported in this browser."}
                </p>
              </div>
            ) : (
              <ul>
                {items.map((item) => (
                  <li key={item.id} className="border-b border-[color:var(--fenrix-line-soft)] last:border-0">
                    <Link
                      href={item.url}
                      onClick={() => setOpen(false)}
                      className="fx-tap flex items-start gap-3 px-4 py-3 hover:bg-white/5"
                    >
                      {!item.read && <span aria-hidden className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-fenrix-volt" />}
                      <span className={`min-w-0 flex-1 ${item.read ? "pl-[18px]" : ""}`}>
                        <span className="block truncate text-sm font-bold text-white">{item.title}</span>
                        {item.body && <span className="block truncate fx-meta">{item.body}</span>}
                        <span className="mt-0.5 block fx-label-sm text-zinc-600">{timeAgo(item.ts)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {supported && !subscribed && items.length === 0 && (
            <div className="flex items-center gap-2 border-t border-[color:var(--fenrix-line-soft)] px-4 py-2.5 text-zinc-600">
              <BellOff className="h-3.5 w-3.5 shrink-0" />
              <span className="fx-meta">Enable push to get match alerts here.</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
