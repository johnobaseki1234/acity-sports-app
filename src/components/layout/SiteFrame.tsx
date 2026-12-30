"use client";

import { usePathname } from "next/navigation";
import PublicAnalytics from "./PublicAnalytics";
import Header from "./Header";
import BottomNav from "./BottomNav";
import ToastProvider from "../realtime/ToastProvider";
import { LiveTicker } from "../realtime/LiveTicker";
import { LiveDataRefresher } from "../realtime/LiveDataRefresher";
import ServiceWorkerRegister from "../pwa/ServiceWorkerRegister";

export default function SiteFrame({ children, banner }: {
  children: React.ReactNode;
  banner: React.ReactNode;
}) {
  // A venue screen has its own subscription. Never overlay other games or alerts.
  if (usePathname().startsWith("/display/")) return <main>{children}</main>;
  return (
    <>
      <PublicAnalytics />
      <ToastProvider>
        <LiveDataRefresher />
        <Header />
        <LiveTicker />
        <main className="max-w-5xl mx-auto px-4 sm:px-5 pt-5 pb-40 md:pb-24">{children}</main>
        {banner}
        <BottomNav />
      </ToastProvider>
      <ServiceWorkerRegister />
    </>
  );
}
