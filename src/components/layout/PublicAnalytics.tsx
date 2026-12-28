"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { isPublicPage } from "@/lib/auth/routes";

const measurement = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
let started = false;

export default function PublicAnalytics() {
  const path = usePathname();
  useEffect(() => {
    if (!measurement || !/^G-[A-Z0-9]+$/.test(measurement)) return;
    const disabled = "ga-disable-" + measurement;
    const setDisabled = (value: boolean) => Reflect.set(window, disabled, value);
    const allowed = isPublicPage(path) && !location.hash && !location.search;
    setDisabled(!allowed);
    if (!allowed) return;

    if (!started) {
      started = true;
      const win = window as Window & { dataLayer?: unknown[] };
      const layer = win.dataLayer ??= [];
      // Analytics expects an arguments object for each command.
      function track(..._args: unknown[]) {
        // eslint-disable-next-line prefer-rest-params -- gtag distinguishes Arguments from arrays.
        layer.push(arguments);
      }
      track("js", new Date());
      track("config", measurement, { page_referrer: "", page_location: location.origin + path });
      const script = document.createElement("script");
      script.src = "https://www.googletagmanager.com/gtag/js?id=" + measurement;
      script.referrerPolicy = "no-referrer";
      script.async = true;
      document.head.appendChild(script);
    }
    return () => { setDisabled(true); };
  }, [path]);
  return null;
}
