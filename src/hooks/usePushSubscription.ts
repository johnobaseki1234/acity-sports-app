"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getVisitorId } from "@/lib/utils/visitorId";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

/** Subscribes/unsubscribes this browser to Web Push, backed by `push_subscriptions`. */
export function usePushSubscription() {
  const [subscribed, setSubscribed] = useState(false);
  const [supported, setSupported] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function check() {
      const isSupported = typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window;
      setSupported(isSupported);
      if (!isSupported) {
        setLoading(false);
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      setSubscribed(!!existing);
      setLoading(false);
    }
    check();
  }, []);

  const subscribe = useCallback(async () => {
    const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapidKey) return;

    const permission = await Notification.requestPermission();
    if (permission !== "granted") return;

    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidKey) as BufferSource,
    });

    const json = subscription.toJSON();
    const supabase = createClient();
    await supabase.from("push_subscriptions").upsert(
      {
        user_id: getVisitorId(),
        endpoint: json.endpoint!,
        p256dh: json.keys!.p256dh,
        auth: json.keys!.auth,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "endpoint" }
    );
    setSubscribed(true);
  }, []);

  const unsubscribe = useCallback(async () => {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return;

    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();

    const supabase = createClient();
    await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
    setSubscribed(false);
  }, []);

  const toggle = useCallback(async () => {
    if (subscribed) await unsubscribe();
    else await subscribe();
  }, [subscribed, subscribe, unsubscribe]);

  return { subscribed, supported, loading, subscribe, unsubscribe, toggle };
}
